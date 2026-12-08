// Sending SOL or USDC out of the Clue wallet. The plain parts, with no network and no wallet, so they are easy to test.
// The browser builds the transaction from these, and the person's own wallet signs it.

export const TOKENS = {
  sol: { label: 'SOL', decimals: 9 },
  usdc: { label: 'USDC', decimals: 6 },
  cash: { label: 'CASH', decimals: 6 },   // World's settlement token. Winning positions pay out in it.
};
// Left in the wallet when someone sends "all" SOL, so the fee (and the new token account for the receiver) can still be paid.
export const SOL_RESERVE = 0.003;

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
/** A Solana address is 32 bytes in base58. Checks the text really decodes to that, not just that it looks right. */
export function isAddress(s) {
  const t = String(s || '').trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t)) return false;
  let n = 0n;
  for (const ch of t) n = n * 58n + BigInt(B58.indexOf(ch));
  let bytes = 0;
  while (n > 0n) { bytes++; n >>= 8n; }
  for (const ch of t) { if (ch === '1') bytes++; else break; }
  return bytes === 32;
}

/** "12.5" to the smallest unit, as a BigInt. Refuses empty, negative, zero, more decimals than the token has, and anything that is not a plain number. */
export function toBaseUnits(text, decimals) {
  const t = String(text ?? '').trim();
  if (!/^\d+\.?\d*$/.test(t) || t.endsWith('.')) throw new Error('Enter an amount, such as 10 or 2.5.');
  const [whole, frac = ''] = t.split('.');
  if (frac.length > decimals) throw new Error(`That token only goes to ${decimals} decimal places.`);
  const units = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, '0') || '0');
  if (units <= 0n) throw new Error('Enter an amount above zero.');
  if (units >= 1n << 63n) throw new Error('That amount is too large.');
  return units;
}

/** The SPL token TransferChecked instruction data: [12, amount as 8 bytes little-endian, decimals]. */
export function transferCheckedData(units, decimals) {
  const out = new Uint8Array(10);
  out[0] = 12;
  let n = BigInt(units);
  for (let i = 1; i <= 8; i++) { out[i] = Number(n & 0xffn); n >>= 8n; }
  out[9] = decimals;
  return out;
}

/**
 * Checks a send before the wallet is asked. Returns { units, label } or throws a plain message.
 * balance is in whole tokens (what the wallet holds), or null when it could not be read.
 */
export function checkSend({ to, token, amount, from, balance }) {
  const tk = TOKENS[token];
  if (!tk) throw new Error('Choose USDC, CASH or SOL.');
  if (!isAddress(to)) throw new Error('That is not a Solana address. Check it and try again.');
  if (from && String(to).trim() === String(from)) throw new Error('That is your own wallet address.');
  const units = toBaseUnits(amount, tk.decimals);
  if (balance !== null && balance !== undefined) {
    const have = BigInt(Math.floor(Number(balance) * 10 ** tk.decimals + 1e-6));
    if (units > have) throw new Error(`Your wallet holds ${Number(balance).toFixed(tk.decimals === 9 ? 4 : 2)} ${tk.label}, which is less than this.`);
    if (token === 'sol' && Number(balance) - Number(amount) < SOL_RESERVE - 1e-9) throw new Error(`Keep about ${SOL_RESERVE} SOL in the wallet to pay the network fee. Send a little less.`);
  }
  return { units, label: tk.label, decimals: tk.decimals };
}

/** The most that can be sent of a token, as text for the Max button. */
export function maxSend(token, balance) {
  const b = Number(balance) || 0;
  if (TOKENS[token]?.decimals === 9) return Math.max(0, Math.floor((b - SOL_RESERVE) * 1e9) / 1e9).toString();
  return (Math.floor(b * 1e6) / 1e6).toString();
}
