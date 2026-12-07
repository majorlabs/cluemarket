// Bridge between the plain-JS Clue site and Privy's React SDK.
// Built to public/privy.js with `npm run build:privy`. Loaded only when a visitor
// chooses Privy sign-in, so it does not slow the normal page.
import React, { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { PrivyProvider, usePrivy, useLogin, useSigners } from '@privy-io/react-auth';
import { toSolanaWalletConnectors, useWallets as useSolanaWallets, useSignTransaction, useSignMessage, useExportWallet } from '@privy-io/react-auth/solana';

const state = { api: null, waiting: null };

function Bridge() {
  const { ready, authenticated, logout, getAccessToken } = usePrivy();
  const { wallets: solWallets } = useSolanaWallets();
  const { signTransaction } = useSignTransaction();
  const { signMessage } = useSignMessage();
  const { exportWallet } = useExportWallet();
  const { addSigners, removeSigners } = useSigners();
  const ref = useRef({});
  ref.current = { ready, authenticated, logout, getAccessToken };
  // The person's Solana wallet: the one Privy made for an email or Google sign-in, else the one they connected (Phantom, Solflare, ...).
  const sol = solWallets.find((x) => x.standardWallet && x.standardWallet.name === 'Privy') || solWallets[0] || null;
  const solRef = useRef(null);
  solRef.current = { sol, signTransaction, signMessage, exportWallet, addSigners, removeSigners };
  useEffect(() => {
    if (!sol || !authenticated) { window.cluePrivySolana = null; return; }
    const address = sol.address;
    window.cluePrivySolana = {
      isPrivy: true,
      wallet: (sol.standardWallet && sol.standardWallet.name) || 'Wallet',
      publicKey: { toString: () => address, toBase58: () => address },
      async connect() { return {}; },
      // Takes a transaction object with serialize() and returns one, so the Solana code keeps its own web3.js.
      async signTransaction(tx) {
        const { sol: w, signTransaction: sign } = solRef.current;
        const out = await sign({ transaction: tx.serialize(), wallet: w, chain: 'solana:mainnet' });
        return { serialize: () => out.signedTransaction };
      },
      async signAllTransactions(txs) { const r = []; for (const t of txs) r.push(await this.signTransaction(t)); return r; },
      async signMessage(bytes) {
        const { sol: w, signMessage: sign } = solRef.current;
        return sign({ message: bytes, wallet: w });
      },
    };
  }, [sol && sol.address, authenticated]);
  // Lets the person give Clue's signing key permission on their own wallet (and take it back). Only for the wallet Privy made for them.
  useEffect(() => {
    if (!authenticated) { window.cluePrivySigners = null; return; }
    window.cluePrivySigners = {
      add: (address, signerId, policyId) => solRef.current.addSigners({ address, signers: [{ signerId, policyIds: policyId ? [policyId] : [] }] }),
      remove: (address) => solRef.current.removeSigners({ address }),
    };
  }, [authenticated]);
  const { login } = useLogin({
    onComplete: async () => {
      const w = state.waiting;
      state.waiting = null;
      if (!w) return;
      try { w.resolve(await ref.current.getAccessToken()); } catch (e) { w.reject(e); }
    },
    onError: (error) => {
      const w = state.waiting;
      state.waiting = null;
      if (w) w.reject(new Error(String(error || 'Sign-in was cancelled.')));
    },
  });
  useEffect(() => {
    state.api = {
      ready: () => ref.current.ready,
      // Opens Privy's sign-in. Resolves with a Privy access token.
      async login() {
        if (!ref.current.ready) throw new Error('Privy is still loading. Try again in a moment.');
        if (ref.current.authenticated) return ref.current.getAccessToken();
        return new Promise((resolve, reject) => { state.waiting = { resolve, reject }; login(); });
      },
      async logout() { if (ref.current.authenticated) await ref.current.logout(); },
      authenticated: () => ref.current.authenticated,
      // Shows the person the private key of the wallet Privy made for them, in Privy's own window, so they can keep it or import it elsewhere.
      async exportKey() {
        const { sol: w, exportWallet: exp } = solRef.current;
        if (!w || !(w.standardWallet && w.standardWallet.name === 'Privy')) throw new Error('Only a wallet made by Clue can be exported. Your own wallet app already holds its keys.');
        await exp({ address: w.address });
      },
    };
  }, [login]);
  return null;
}

// On a phone the wallet apps open directly. Privy's WalletConnect row opens a long mixed list led by Ethereum wallets, where Solana wallets
// have to be searched for, so it is only offered on a computer, where it shows a QR code for a phone wallet.
const PHONE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches && window.innerWidth < 900);
const WALLETS = ['phantom', 'solflare', 'jupiter', 'backpack', 'detected_solana_wallets', ...(PHONE ? [] : ['wallet_connect_qr_solana'])];

export function mount(appId) {
  const el = document.createElement('div');
  el.id = 'privy-root';
  document.body.append(el);
  createRoot(el).render(
    <PrivyProvider
      appId={appId}
      config={{
        loginMethods: ['email', 'google', 'wallet'],
        appearance: { theme: 'dark', accentColor: '#ff6a2d', logo: '/assets/clue-mark-on-dark.svg', showWalletLoginFirst: false, walletChainType: 'solana-only', walletList: WALLETS },
        // People who sign in with just an email get a wallet made for them. Anyone who already has one is left alone.
        embeddedWallets: { ethereum: { createOnLogin: 'off' }, solana: { createOnLogin: 'users-without-wallets' } },
        // Phantom, Solflare and other Solana wallets through Privy's own connectors.
        externalWallets: { solana: { connectors: toSolanaWalletConnectors() } },
      }}
    >
      <Bridge />
    </PrivyProvider>,
  );
}

// Public entry used by app.js
window.cluePrivy = {
  async init(appId) { if (!document.getElementById('privy-root')) mount(appId); await new Promise((r) => setTimeout(r, 0)); },
  async login() {
    // Privy takes a few seconds to start the first time. Wait for it instead of failing.
    const deadline = Date.now() + 25000;
    while (Date.now() < deadline && !(state.api && state.api.ready())) await new Promise((r) => setTimeout(r, 100));
    if (!(state.api && state.api.ready())) throw new Error('Privy is taking too long to start. Check your connection and try again.');
    return state.api.login();
  },
  async logout() { if (state.api) await state.api.logout(); },
  async exportKey() {
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline && !(state.api && state.api.ready() && window.cluePrivySolana)) await new Promise((r) => setTimeout(r, 150));
    if (!state.api) throw new Error('Wallet is still loading. Try again in a moment.');
    return state.api.exportKey();
  },
};
