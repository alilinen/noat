"""Audit public provider coverage. All network requests use fixed, keyless URLs."""

import argparse
from datetime import date, datetime, timezone
from decimal import Decimal
from hashlib import sha256
from http.client import HTTPException
import json
import math
from pathlib import Path
import re
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET


PUBLIC_INPUTS = {
    "currencies.json": "https://api.frankfurter.dev/v2/currencies",
    "rates.json": "https://api.frankfurter.dev/v2/rates?base=USD",
    "oxr-currencies.json": "https://openexchangerates.org/api/currencies.json",
    "list-one.xml": "https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml",
}
ACCESS_CHECKS = {
    "openExchangeRatesLatest": "https://openexchangerates.org/api/latest.json",
    "finnhubOandaSymbols": "https://finnhub.io/api/v1/forex/symbol?exchange=OANDA",
}


def public_request(url):
    return urlopen(Request(url, headers={"User-Agent": "Noat-provider-audit/1"}), timeout=15)


def public_inputs():
    inputs = {}
    for name, url in PUBLIC_INPUTS.items():
        with public_request(url) as response:
            data = response.read(2_000_001)
        if len(data) > 2_000_000:
            raise ValueError("oversize public response")
        inputs[name] = data
    return inputs


def keyless_status(url):
    try:
        with public_request(url) as response:
            return response.status
    except HTTPError as error:
        with error:
            return error.code
    except (OSError, HTTPException):
        return None


def source_date(value):
    if isinstance(value, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        try:
            return date.fromisoformat(value)
        except ValueError:
            pass
    return None


def usable_quote(quote, as_of):
    observed = source_date(quote.get("date"))
    rate = quote.get("rate")
    return (quote.get("base") == "USD" and observed is not None
            and 0 <= (as_of - observed).days <= 7
            and isinstance(rate, Decimal) and rate.is_finite()
            and 0 < float(rate) < math.inf)


def index_rows(rows, field):
    if not isinstance(rows, list):
        raise ValueError("provider response must be an array")
    index = {}
    for row in rows:
        code = row.get(field) if isinstance(row, dict) else None
        if not isinstance(code, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9:_.-]{0,79}", code):
            raise ValueError("missing or malformed provider identifier")
        index[code] = None if code in index else row
    return index


def audit(metadata, rates, registry, oxr_names, as_of):
    cutoff = source_date(as_of)
    published = source_date(registry.get("Pblshd"))
    if not cutoff or registry.tag != "ISO_4217" or not published or published > cutoff:
        raise ValueError("invalid ISO registry")
    if (not isinstance(oxr_names, dict) or "USD" not in oxr_names
            or not all(isinstance(name, str) and name.strip() for name in oxr_names.values())):
        raise ValueError("invalid OXR name catalog")
    units = {
        entry.findtext("Ccy"): (entry.findtext("CcyNbr"), int(entry.findtext("CcyMnrUnts")))
        for entry in registry.iter("CcyNtry")
        if entry.find("CcyNm") is not None and entry.find("CcyNm").get("IsFund") not in ("true", "1")
        and (entry.findtext("CcyMnrUnts") or "").isdigit()
    }
    currencies = index_rows(metadata, "iso_code")
    quotes = index_rows(rates, "quote")
    assets = []
    excluded = []
    for code in sorted(currencies.keys() | quotes.keys()):
        row, quote = currencies.get(code), quotes.get(code)
        if code not in currencies or code not in quotes:
            reason = "missing metadata or USD quote"
        elif row is None or quote is None:
            reason = "ambiguous provider identifier"
        elif row.get("type") not in ("currency", "crypto"):
            reason = "unsupported asset type"
        elif row["type"] == "currency" and code not in units:
            reason = "outside current non-fund ISO currency list"
        elif row["type"] == "currency" and row.get("iso_numeric") != units[code][0]:
            reason = "ISO numeric code mismatch"
        elif not usable_quote(quote, cutoff):
            reason = "invalid or stale USD quote"
        elif (not isinstance(row.get("name"), str) or not row["name"].strip()
              or not source_date(row.get("start_date")) or not source_date(row.get("end_date"))
              or not row["start_date"] <= quote["date"] <= row["end_date"] <= as_of):
            reason = "invalid name or publication dates"
        else:
            reason = None
        if reason:
            excluded.append({"code": code, "reason": reason})
            continue
        group = "crypto" if row["type"] == "crypto" else "fiat"
        same_bitcoin = code == "BTC" and row["name"] == oxr_names.get("BTC") == "Bitcoin"
        assets.append({
            "code": code, "group": group, "name": row["name"],
            "minorUnits": units[code][1] if group == "fiat" else None, "sourceSymbol": code,
            "oxrCandidateSymbol": code if code in oxr_names and (group == "fiat" or same_bitcoin) else None,
            "publicationFrom": row["start_date"], "publicationThrough": row["end_date"],
            "observedOn": quote["date"], "usdRate": str(quote["rate"]),
        })
    if not any(a["code"] == "USD" and a["group"] == "fiat" and Decimal(a["usdRate"]) == 1
               for a in assets):
        raise ValueError("missing valid USD identity")
    fiat = sum(asset["group"] == "fiat" for asset in assets)
    return {
        "asOf": as_of, "isoPublishedOn": registry.get("Pblshd"),
        "source": "Frankfurter v2 (blended USD reference rates)",
        "cadence": "daily", "timePrecision": "date",
        "inputRows": {"metadata": len(metadata), "usdRates": len(rates), "oxrNames": len(oxr_names)},
        "counts": {"fiat": fiat, "crypto": len(assets) - fiat, "total": len(assets)},
        "assets": assets, "excluded": excluded,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inputs", type=Path, help="replay the four public source files listed in docs/provider-contracts.md")
    parser.add_argument("--as-of", help="UTC YYYY-MM-DD of a captured input set")
    args = parser.parse_args()
    if bool(args.inputs) != bool(args.as_of):
        parser.error("--inputs and --as-of must be supplied together for offline replay")
    try:
        if args.inputs:
            inputs = {name: (args.inputs / name).read_bytes() for name in PUBLIC_INPUTS}
        else:
            inputs = public_inputs()
        metadata = json.loads(inputs["currencies.json"])
        rates = json.loads(inputs["rates.json"], parse_float=Decimal, parse_int=Decimal)
        registry = ET.fromstring(inputs["list-one.xml"])
        oxr_names = json.loads(inputs["oxr-currencies.json"])
        received = datetime.now(timezone.utc)
        as_of = args.as_of or received.date().isoformat()
        report = audit(metadata, rates, registry, oxr_names, as_of)
        report["inputSha256"] = {name: sha256(data).hexdigest() for name, data in inputs.items()}
        if not args.inputs:
            report["receivedAt"] = received.isoformat(timespec="seconds")
            report["keylessHttpStatus"] = {name: keyless_status(url) for name, url in ACCESS_CHECKS.items()}
    except (ValueError, OSError, HTTPException, ET.ParseError):
        parser.exit(1, "Audit failed. Check the four public inputs, their dates and the USD identity.\n")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
