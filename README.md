# WhistleLeak: Decentralized Whistleblower Platform

## Overview

**WhistleLeak** is a Web3 protocol built on the Stacks blockchain (using Clarity smart contracts) that enables secure, anonymous submission and distribution of sensitive leaks by whistleblowers. It addresses real-world problems such as:

- **Retaliation Risks**: Traditional leak platforms (e.g., WikiLeaks) expose submitters to tracing and legal threats. WhistleLeak uses zero-knowledge proofs (ZKPs) for anonymous submissions and automated escrow funds for legal defenses.
- **Tamper-Proof Integrity**: Leaks are timestamped on-chain with cryptographic hashes, providing indisputable proof of existence and preventing alterations.
- **Censorship Resistance**: P2P distribution via IPFS ensures leaks can't be taken down by centralized authorities, democratizing access to public-interest information.
- **Incentivization and Verification**: Token-based bounties reward verified leaks, while community oracles validate authenticity, reducing misinformation in high-stakes exposures (e.g., corporate fraud, government corruption).

The protocol solves these by combining blockchain immutability, P2P storage, and smart contract automation. Users submit encrypted leaks off-chain (via a dApp frontend), pinning hashes on-chain. Distribution happens peer-to-peer, with automated protections like delayed releases or redaction triggers.

**Key Features**:
- Anonymous submission with ZKP-based identity hiding.
- On-chain proof-of-leak (hash + timestamp).
- P2P/IPFS for content storage and distribution.
- Automated bounty payouts upon verification.
- Escrow for whistleblower protection funds (e.g., legal aid).
- Modular contracts for extensibility (e.g., DAO governance).

Built with **Clarity** on Stacks for Bitcoin-secured finality. Frontend can integrate with Hiro Wallet for STX transactions.

## Architecture

### High-Level Components
1. **Frontend dApp**: React/Vue app for uploading leaks (encrypted via client-side libs like `crypto-js`). Integrates with IPFS (via `ipfs-http-client`) for pinning and Stacks.js for contract interactions.
2. **Off-Chain Storage**: IPFS for encrypted leak files, ensuring anonymity and decentralization.
3. **On-Chain Layer**: 6 Clarity smart contracts handling submission, verification, bounties, access, protection, and governance.
4. **P2P Distribution**: Leaks are shared via libp2p or WebTorrent, triggered post-on-chain confirmation.
5. **Oracles**: Off-chain verifiers (e.g., Chainlink on Stacks) for leak authenticity.

### Data Flow
1. Whistleblower encrypts leak → Pins to IPFS → Submits hash + metadata to `LeakRepository` contract (anonymously via ZKP).
2. Community stakes on verification via `VerificationOracle`.
3. Upon threshold verification, bounty released from `BountyManager`.
4. Access granted via `AccessControl` (e.g., time-locked or role-based).
5. Protection funds auto-allocated from `ProtectionFund` for submitter claims.
6. Governance updates via `GovernanceDAO`.


## Smart Contracts

The protocol uses **6 solid Clarity smart contracts**, each with defined traits for composability. Contracts are deployed on Stacks mainnet/testnet. All use standard Clarity patterns: maps for state, defined functions for access control, and errors for safety.

### 1. LeakRepository (Core Submission Contract)
   - **Purpose**: Stores leak hashes, timestamps, and metadata on-chain for tamper-proof proof-of-publication.
   - **Key Functions**:
     - `submit-leak (hash: (buff 32), metadata: (string-ascii 256))`: Anonymous submission (integrates ZKP via off-chain proof).
     - `get-leak (leak-id: uint)`: Retrieves hash and status.
   - **State**: Map of `leak-id` to `{hash, timestamp, submitter-anon-id, status}`.
   - **Real-World Solve**: Provides court-admissible timestamps (e.g., for Snowden-like cases).
   - **Clarity Snippet**:
     ```clarity:disable-run
     (define-data-var submission-count uint u0)
     (define-map leaks uint {hash: (buff 32), timestamp: uint, status: (string-ascii 20)})

     (define-public (submit-leak (hash: (buff 32)) (metadata: (string-ascii 256)))
       (let ((new-id (+ (var-get submission-count) u1)))
         (map-insert leaks new-id {hash: hash, timestamp: block-height, status: "pending"})
         (var-set submission-count new-id)
         (ok new-id)))
     ```

### 2. VerificationOracle (Crowdsourced Validation)
   - **Purpose**: Allows staked users to vote on leak authenticity, automating verification with slashing for bad actors.
   - **Key Functions**:
     - `stake-vote (leak-id: uint, valid: bool)`: Stake STX to vote.
     - `tally-verification (leak-id: uint)`: Compute consensus (e.g., >51% valid votes).
   - **State**: Map of `leak-id` to `{votes-for, votes-against, total-staked}`.
   - **Real-World Solve**: Filters fake leaks, building trust in exposures (e.g., Panama Papers verification).
   - **Clarity Snippet**:
     ```clarity
     (define-map votes {leak-id: uint, voter: principal} {vote: bool, stake: uint})

     (define-public (stake-vote (leak-id: uint) (valid: bool))
       (if (> tx-sender-stx-balance u1000)  ;; Min stake check
         (let ((key {leak-id: leak-id, voter: tx-sender}))
           (map-insert votes key {vote: valid, stake: (stx-get-balance tx-sender)})
           (ok true))
         (err u100)))  ;; Insufficient stake
     ```

### 3. BountyManager (Incentive Layer)
   - **Purpose**: Manages token bounties for verified leaks, funded by DAO or donations.
   - **Key Functions**:
     - `fund-bounty (amount: uint)`: Deposit SIP-009 tokens (e.g., custom WLK token).
     - `claim-bounty (leak-id: uint)`: Payout to anonymous submitter post-verification.
   - **State**: Map of `leak-id` to `{bounty-pool: uint, claimed: bool}`.
   - **Real-World Solve**: Encourages submissions on underreported issues (e.g., environmental scandals).
   - **Clarity Snippet**:
     ```clarity
     (define-fungible-token wl-token u1000000)  ;; Bounty token

     (define-map bounties uint {pool: uint, claimed: bool})

     (define-public (claim-bounty (leak-id: uint))
       (let ((bounty (unwrap! (map-get? bounties leak-id) (err u101))))
         (assert (not bounty.claimed) err u102)
         (ft-transfer? wl-token bounty.pool tx-sender)
         (map-set bounties leak-id {pool: u0, claimed: true})
         (ok true)))
     ```

### 4. AccessControl (Permissioned Distribution)
   - **Purpose**: Controls leak access (e.g., time-delayed release or role-based viewing) to protect sources.
   - **Key Functions**:
     - `set-access-rule (leak-id: uint, rule: (string-ascii 50))`: E.g., "delay-30-days".
     - `request-access (leak-id: uint)`: Check and grant IPFS CID if eligible.
   - **State**: Map of `leak-id` to `{access-rule, release-height}`.
   - **Real-World Solve**: Prevents immediate backlash, allowing safe timed releases.
   - **Clarity Snippet**:
     ```clarity
     (define-map access-rules uint {rule: (string-ascii 50), release-height: uint})

     (define-read-only (can-access (leak-id: uint))
       (>= block-height (get release-height (unwrap! (map-get? access-rules leak-id) {rule: "", release-height: u0}))))
     ```

### 5. ProtectionFund (Automated Safeguards)
   - **Purpose**: Escrows STX for whistleblower protections (e.g., auto-claim for legal fees upon doxxing reports).
   - **Key Functions**:
     - `deposit-protection (amount: uint)`: Fund the pool.
     - `claim-protection (proof: (buff 128))`: ZKP-based claim (off-chain verified).
   - **State**: `{total-fund: uint, claims-map: (map uint uint)}`.
   - **Real-World Solve**: Provides financial/legal buffers, reducing defection rates among potential whistleblowers.
   - **Clarity Snippet**:
     ```clarity
     (define-data-var protection-pool uint u0)

     (define-public (claim-protection (claim-id: uint) (amount: uint))
       (assert (<= amount (var-get protection-pool)) err u103)
       (stx-transfer? amount tx-sender .protection-vault)
       (var-set protection-pool (- (var-get protection-pool) amount))
       (ok true))
     ```

### 6. GovernanceDAO (Extensibility Layer)
   - **Purpose**: SIP-010-like DAO for proposal voting on protocol upgrades (e.g., new verification thresholds).
   - **Key Functions**:
     - `propose-upgrade (description: (string-ascii 256))`: Submit proposal.
     - `vote-on-proposal (prop-id: uint, support: bool)`: Weighted STX vote.
   - **State**: Map of `prop-id` to `{votes, executed}`.
   - **Real-World Solve**: Adapts to evolving threats (e.g., new anonymity tech).
   - **Clarity Snippet**:
     ```clarity
     (define-map proposals uint {description: (string-ascii 256), yes-votes: uint, executed: bool})

     (define-public (vote-on-proposal (prop-id: uint) (support: bool))
       (let ((prop (unwrap! (map-get? proposals prop-id) (err u104))))
         (if support
           (map-set proposals prop-id {description: (get description prop), yes-votes: (+ (get yes-votes prop) (stx-get-balance tx-sender)), executed: (get executed prop)})
           (ok true))
         (ok true)))
     ```

## Deployment & Setup

### Prerequisites
- Stacks CLI (`clarinet`) for local dev.
- Hiro Wallet for testing.
- Node.js for frontend.

### Local Development
1. Clone repo: <this-repo>
2. Install: `npm install`.
3. Run: `clarinet integrate` (tests contracts).
4. Deploy: `clarinet deploy --network local`.

### Testing
- Unit tests in `/tests/` using Clarinet (covers edge cases like invalid hashes).
- Integration: Simulate submissions with IPFS mock.

### Frontend Integration
- Use `@stacks/transactions` for contract calls.
- Encrypt leaks: `const encrypted = CryptoJS.AES.encrypt(content, key);`.
- Pin to IPFS: `ipfs.add(encrypted)` → Submit CID hash.

## Tokenomics
- **WLK Token**: Governance + bounty utility (total supply: 1M, 20% for bounties).
- **STX Integration**: Gas + staking.

## Roadmap
 Testnet launch, ZKP integration.
 Mainnet, P2P beta.
 DAO activation, partnerships (e.g., EFF for legal).

## Contributing
Fork, PR with tests. Follow Clarity style guide.

## License
MIT. See `/LICENSE`.