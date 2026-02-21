# Chonkly — Solana Runtime Prototype

A full-stack prototype demonstrating a dual-layer Web3 platform where Ethereum handles NFT ownership and Solana powers an optional programmable commerce runtime embedded inside HTML art.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Core Architecture](#core-architecture)
3. [Platform Pages](#platform-pages)
4. [Getting Started](#getting-started)
5. [Studio — How to Use](#studio--how-to-use)
6. [Commerce Builder](#commerce-builder)
7. [Solana Runtime Bridge](#solana-runtime-bridge)
8. [Payment Flow](#payment-flow)
9. [Module System](#module-system)
10. [File Structure](#file-structure)
11. [Technical Stack](#technical-stack)
12. [Environment Notes](#environment-notes)

---

## Project Overview

Chonkly is an HTML art platform built on two independent blockchain layers:

- **Ethereum** — NFT ownership, provenance, and transfers. This layer is always present and does not depend on Solana in any way.
- **Solana** — An optional, toggleable commerce runtime that can be injected into any HTML art piece. Collectors can purchase runtime enhancements, unlock content, and trigger animations by paying SOL directly from within the rendered art.

The key design principle is that the two layers never couple. Ethereum NFT ownership is unaffected whether Solana commerce is enabled or not. Artists opt in to the Solana runtime voluntarily by using the Studio.

---

## Core Architecture

```
Artist creates HTML art
        |
        v
  Chonk Studio (this app)
        |
        |-- Ethereum Layer (always active)
        |     NFT minted on ETH chain
        |     Ownership record on-chain
        |     Transfers and royalties via ETH
        |
        |-- Solana Layer (optional, toggled by artist)
              Commerce runtime injected into HTML
              Collectors pay SOL to trigger actions
              Actions: unlock content, apply themes,
                       trigger animations, download assets
```

**Communication between iframe and parent app:**

The HTML art runs inside an iframe using the srcdoc attribute. The Solana runtime script inside the iframe communicates with the React parent via window.postMessage. The parent handles all wallet and transaction logic — the iframe never has direct wallet access.

Message types:

| Direction | Message Type | Purpose |
|---|---|---|
| iframe to parent | CHONKLY_SOL_REQUEST | Collector clicked a pay button |
| parent to iframe | CHONKLY_SET_WALLET | Passes connected wallet address to iframe |
| parent to iframe | CHONKLY_SOL_SUCCESS | Transaction confirmed, trigger action |
| parent to iframe | CHONKLY_SOL_ERROR | Transaction failed, re-enable button |

---

## Platform Pages

### Studio

The primary workspace. Artists paste or write HTML, toggle the Solana Commerce layer, and use the Commerce Builder to insert Solana action buttons into their code. The preview updates in real time.

### NFT Marketplace

Browse Ethereum-based HTML art NFTs. Each card shows the artwork palette, tag, creator address, ETH price, and whether the piece has Solana modules available. Clicking a card takes you directly to Collector View for that piece.

### Module Marketplace

A Solana-powered marketplace for runtime enhancements. Two tabs:

- **Runtime Enhancements** — modules for collectors (themes, effects, audio, downloads)
- **Studio Modules** — tools for artists (palette injectors, effect layers)

Modules are purchased with SOL. The creator receives 85% and the platform receives 15%.

### Collector View

The end-user experience. Shows the HTML art in a live interactive iframe alongside the Enhancements panel. If Solana modules are available for the piece, collectors can purchase and apply them directly. A Developer Mode toggle reveals the Activity Console for debugging the payment bridge.

---

## Getting Started

**Requirements:**

- Node.js 18 or later
- npm
- Phantom wallet browser extension (required for testing Solana payments)

**Install and run:**

```bash
npm install
npm run dev
```

The app runs at http://localhost:5173 by default.

**Build for production:**

```bash
npm run build
```

Output goes to the dist/ folder.

---

## Studio — How to Use

1. Open the app. The Studio tab is the default view.
2. The left panel is the code editor. Paste any HTML here — full documents or fragments both work.
3. The right panel is a live preview. It updates automatically 150ms after you stop typing.
4. To enable Solana commerce features, toggle **Solana Commerce** in the top navigation bar.
5. When the toggle is on, the Commerce Builder sidebar opens on the right side.
6. Use the Commerce Builder to configure and insert payment buttons into your HTML.
7. When finished, click **Save** to copy the final HTML (with runtime injected) to your clipboard.

**Fullscreen preview:**

Click the Expand button in the preview panel topbar to hide the editor and view the art at full width. Click again to restore the split view.

**Tab key support:**

The editor supports the Tab key — pressing Tab inserts two spaces at the cursor position rather than moving focus away from the textarea.

**Full HTML document support:**

You can paste a complete HTML document including doctype, head, and body tags. The Studio detects this and will not double-wrap the content. The Solana runtime is injected before the closing body tag automatically.

---

## Commerce Builder

The Commerce Builder is the sidebar panel that appears when Solana Commerce is enabled. It has two tabs.

### Insert Action tab

Defines a Solana action button and inserts it into the HTML at the current cursor position.

| Field | Purpose |
|---|---|
| Button Text | The label shown on the button in the rendered art |
| Amount (SOL) | How much the collector pays to trigger the action |
| Target Selector | CSS selector for the element to show or animate after payment |
| Recipient Wallet | The wallet that receives the SOL. Leave blank to use the connected wallet |
| Action Type | What happens inside the iframe after payment is confirmed |
| Payload | Additional data for theme class names, download URLs, or custom handlers |

**Action types:**

| Type | Behaviour after successful payment |
|---|---|
| Trigger Animation | Adds the class chonk-activated to the target element and makes it visible |
| Apply Theme | Adds a CSS class to document.body (specify the class name in Payload) |
| Unlock Content | Makes the target element visible by removing display:none |
| Download Asset | Triggers a file download (specify the file URL in Payload) |
| Custom | Passes the payload string back to the iframe for a developer-defined handler |

Clicking **Insert Into HTML** writes the button code at the cursor position in the editor and moves the cursor after the inserted snippet.

### Create Module tab

Registers a new commerce module in the Module Marketplace. Fill in the module name, description, SOL price, recipient wallet, payload, and type, then click **Create Module**. The module appears immediately in the Module Marketplace under the appropriate tab.

---

## Solana Runtime Bridge

When Solana Commerce is enabled, the Studio auto-injects a self-executing runtime script into the iframe before the closing body tag. This happens in buildSrcdoc() and is invisible to the artist — no manual script tag is needed.

The runtime script does two things:

1. Listens for clicks on any element with the class chonkly-solana-action or chonkly-solana-pay
2. Listens for response messages from the parent (CHONKLY_SOL_SUCCESS, CHONKLY_SOL_ERROR, CHONKLY_SET_WALLET)

When a collector clicks a pay button inside the iframe:

1. The button is immediately disabled and shows "Processing..."
2. A CHONKLY_SOL_REQUEST message is sent to the parent React app with the amount, recipient, target, action, and payload
3. The parent opens Phantom for the collector to approve
4. On approval, the parent broadcasts the transaction to Solana
5. On confirmation, the parent sends CHONKLY_SOL_SUCCESS back to the iframe
6. The runtime executes the configured action (show element, add class, etc.)

The iframe never holds a private key or wallet connection. All signing happens in the parent application through Phantom.

**Button HTML structure:**

```html
<button class="chonkly-solana-action"
  data-action="trigger-animation"
  data-amount="0.05"
  data-recipient="WALLET_ADDRESS"
  data-target="#element-id"
  data-payload="optional-value">
  Button label
</button>
```

All chonkly-solana-action buttons are automatically styled by the runtime. No additional CSS is required.

---

## Payment Flow

**With Phantom installed and a wallet connected:**

1. Collector clicks a pay button in the rendered art
2. Button disables and shows "Processing..."
3. Parent app receives CHONKLY_SOL_REQUEST and constructs a SystemProgram.transfer transaction
4. Phantom wallet opens and asks the collector to approve the transaction
5. On approval, the transaction is signed and broadcast to the selected cluster
6. On confirmation, the parent sends CHONKLY_SOL_SUCCESS to the iframe
7. The configured action runs and the button updates to a completed state

**Without Phantom or without a connected wallet:**

1. Collector clicks the pay button
2. Button shows "Processing..."
3. Parent app logs "Connect Phantom wallet first" to the Activity Console
4. Parent sends CHONKLY_SOL_ERROR to the iframe
5. Button re-enables and reverts to its original label

**Recipient address fallback:**

If data-recipient is empty or not a valid Solana base58 address, the transaction defaults to a self-transfer where the collector pays themselves. This is logged as "demo mode" in the Activity Console and is used for testing when no real recipient wallet is configured.

---

## Module System

Modules are Solana-purchased enhancements that collectors buy in the Module Marketplace and apply to NFT artworks in the Collector View.

**Module types:**

| Type | What it does when applied |
|---|---|
| Theme | Adds a CSS class to the art's document.body to change visual style |
| Effect | Triggers an animation or visual overlay within the art |
| Download | Unlocks a high-resolution or bonus downloadable file |
| Audio | Activates a generative audio layer in the runtime |
| Custom | Developer-defined behaviour via a payload string |

**Ownership flow:**

When a collector purchases a module, the module ID is added to the ownedModules Set in React state. Owned modules show an Apply button in the Collector View Enhancements panel rather than a purchase prompt. Clicking Apply sends CHONKLY_SOL_SUCCESS directly to the iframe with the module's action and payload — no new transaction is required because ownership was already paid for.

**Revenue split:**

Every module purchase routes 85% of the SOL to the creator wallet and 15% to the platform wallet. The split is applied at the transaction construction layer.

---

## File Structure

```
chonk-solana-prototype/
  src/
    App.jsx        Main application — all components, state, and logic in one file
    index.css      All platform styles
    App.css        Minimal, intentionally near-empty
    main.jsx       React entry point
  public/
    chonk.html     Legacy standalone iframe file, kept as reference
  index.html       HTML shell with Space Grotesk font preconnect and gradient favicon
  vite.config.js   Vite build configuration
  package.json     Dependencies and npm scripts
  README.md        This file
```

**Key constants in App.jsx:**

| Name | Purpose |
|---|---|
| SOLANA_RUNTIME_SCRIPT | The JS string injected into every Solana-enabled iframe |
| DEFAULT_HTML | The starter HTML template loaded in the editor on first open |
| MOCK_NFTS | Six sample NFT records for the marketplace demo |
| INIT_MODULES | Six sample module records for the module marketplace demo |
| buildSrcdoc(html, enabled) | Wraps fragments in a full document and injects the runtime if enabled |
| runSolanaTransaction | Shared async helper for building, signing, and broadcasting transactions |

---

## Technical Stack

| Layer | Technology |
|---|---|
| Frontend framework | React 19, Vite 7 |
| Solana SDK | @solana/web3.js 1.98 |
| Wallet integration | Phantom via window.solana |
| Iframe runtime | srcdoc attribute with postMessage bridge |
| Styling | Plain CSS with CSS custom properties, no framework |
| Fonts | Space Grotesk (UI), Fira Code (monospace editor) |

---

## Environment Notes

**Network selection:**

The Devnet / Mainnet toggle in the navigation bar controls which Solana cluster is used for all transactions. Devnet is the default. Switch to Mainnet only when ready for real payments. All Devnet transactions use test SOL with no monetary value.

**Getting Devnet SOL for testing:**

Visit https://faucet.solana.com and airdrop SOL to your Phantom wallet while it is set to Devnet.

**Setting Phantom to Devnet:**

Open Phantom, go to Settings, select Developer Settings, and switch the active network to Devnet.

**iframe sandbox permissions:**

The preview iframe uses the following sandbox flags to support complex HTML art:

```
allow-scripts allow-same-origin allow-popups allow-downloads allow-pointer-lock allow-modals
```

These are required for art that uses canvas APIs, CDN-loaded libraries, pointer lock, and file downloads.

**Known limitations of this prototype:**

- Module ownership and Activity Console logs do not persist across page refreshes — both are stored in React state only
- NFT and module data is entirely mocked; there is no real Ethereum contract or IPFS integration
- Transaction confirmation is not verified on-chain; success is assumed after sendRawTransaction completes without throwing an error
- The self-transfer fallback for invalid recipient addresses is a demo convenience and should not be used in production
