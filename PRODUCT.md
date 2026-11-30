# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

The production stack is SvelteKit 2, Svelte 5, TypeScript and Tailwind CSS v4 on Node.js, with SQLite, a shared background ingestion service, and device-local preferences. See Noat.md for the implementation contract. The interactive demo implements Pocket and Signal in static HTML, CSS and JavaScript.

## Users

People making everyday currency conversions, especially travellers comparing prices on a phone, sometimes offline.

## Product Purpose

Enter an amount in the base card or a comparison currency and see its equivalents immediately. A separate home currency anchors comparisons and history. Success includes an offline conversion after an online visit, accurate freshness information, and saved preferences available without signing in.

## Capabilities and Constraints

Noat.md is the single source of truth for the approved feature set, sources, six history ranges, 170+ combined fiat/crypto target and local saving. The public distribution is one Docker container with SQLite; operators supply their own optional provider keys. Bulk currency-history imports use an opt-in maintenance image. The design demos use labelled synthetic data.

## Brand Commitments

The name is Noat. The product is ad-free and open-source. Pocket and Signal are both selected. Users choose their appearance in the header. The top card cycles through their chosen base currencies, each with its own starting amount.

## Product Principles

- Keep the amount being entered stable as other values update.
- Make rate freshness understandable in the conversion itself.
- Keep personal settings on each device without requiring an account.
- Keep charts anchored to the base shown on the top card.
- Keep initial conversion usable while fresh data loads in the background.
