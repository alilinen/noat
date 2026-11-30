export interface SharedResponse { body: string; status: number; headers: string[][] }

// Streams belong to one Worker request. Share immutable data, then create a fresh response per caller.
export async function shareResponse(response: Response): Promise<SharedResponse> {
  return { body: await response.text(), status: response.status, headers: [...response.headers] };
}
export function restoreResponse(saved: SharedResponse) {
  const headers = new Headers();
  for (const [name, value] of saved.headers) headers.append(name, value);
  return new Response(saved.body, { status: saved.status, headers });
}
