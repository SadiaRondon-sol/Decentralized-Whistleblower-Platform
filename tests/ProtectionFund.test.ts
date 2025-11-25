import { describe, it, expect, beforeEach } from "vitest";

const accounts = {
  deployer: "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM",
  wallet_1: "ST1SJ3DTE5DN7X54YDH5D64R3BCB6A2AG2ZQ8YPD5",
  wallet_2: "ST2CY5V39S146X1RS7CF8PKKJ4QPH9H2MK8ZQ0BRD",
  zkpVerifier: "ST3NBRSFKX28FQ0N2D8T2FW8A01JAX0M4B8YP2Y3Q",
};

interface Claim {
  claimant: string;
  amount: bigint;
  createdAt: bigint;
  expiresAt: bigint;
  processed: boolean;
  proofHash: Uint8Array;
}

class ProtectionFundMock {
  pool: bigint = 0n;
  zkpVerifier: string | null = null;
  claimNonce: bigint = 0n;
  currentCycle: bigint = 0n;
  cycleLength: bigint = 1440n;
  maxClaimsPerCycle: bigint = 100n;
  claims = new Map<bigint, Claim>();
  cycleClaimCount = new Map<bigint, bigint>();
  blockHeight: bigint = 1000n;

  constructor() {
    this.reset();
  }

  reset() {
    this.pool = 0n;
    this.zkpVerifier = null;
    this.claimNonce = 0n;
    this.currentCycle = 0n;
    this.cycleLength = 1440n;
    this.maxClaimsPerCycle = 100n;
    this.claims.clear();
    this.cycleClaimCount.clear();
    this.blockHeight = 1000n;
  }

  private advanceCycle() {
    const cycleStart = this.currentCycle * this.cycleLength;
    if (this.blockHeight >= cycleStart + this.cycleLength) {
      this.currentCycle = this.blockHeight / this.cycleLength;
      this.cycleClaimCount.set(this.currentCycle, 0n);
    }
  }

  setZkpVerifier(verifier: string) {
    if (verifier !== accounts.deployer) {
      this.zkpVerifier = verifier;
      return { ok: true, value: true };
    }
    return { ok: false, value: 100 };
  }

  deposit(amount: bigint) {
    if (amount <= 0n) return { ok: false, value: 102 };
    this.pool += amount;
    return { ok: true, value: amount };
  }

  submitClaim(amount: bigint, expiresIn: bigint, proofHash: Uint8Array, sender: string) {
    this.advanceCycle();
    if (!this.zkpVerifier) return { ok: false, value: 110 };
    if (amount <= 0n || expiresIn <= this.blockHeight) return { ok: false, value: 102 };
    const count = this.cycleClaimCount.get(this.currentCycle) ?? 0n;
    if (count >= this.maxClaimsPerCycle) return { ok: false, value: 109 };

    const claimId = this.claimNonce;
    this.claims.set(claimId, {
      claimant: sender,
      amount,
      createdAt: this.blockHeight,
      expiresAt: expiresIn,
      processed: false,
      proofHash,
    });
    this.cycleClaimCount.set(this.currentCycle, count + 1n);
    this.claimNonce += 1n;
    return { ok: true, value: claimId };
  }

  processClaim(claimId: bigint, verified: boolean, sender: string) {
    if (!this.zkpVerifier || sender !== this.zkpVerifier) return { ok: false, value: 100 };
    const claim = this.claims.get(claimId);
    if (!claim) return { ok: false, value: 103 };
    if (claim.processed) return { ok: false, value: 104 };
    if (this.blockHeight > claim.expiresAt) return { ok: false, value: 106 };
    if (!verified) return { ok: false, value: 105 };
    if (this.pool < claim.amount) return { ok: false, value: 107 };

    this.pool -= claim.amount;
    claim.processed = true;
    this.claims.set(claimId, claim);
    return { ok: true, value: true };
  }

  emergencyWithdraw(amount: bigint, recipient: string, sender: string) {
    if (sender !== accounts.deployer) return { ok: false, value: 100 };
    if (amount > this.pool) return { ok: false, value: 107 };
    this.pool -= amount;
    return { ok: true, value: true };
  }

  getPoolBalance() {
    return { ok: true, value: this.pool };
  }
}

describe("ProtectionFund", () => {
  let mock: ProtectionFundMock;

  beforeEach(() => {
    mock = new ProtectionFundMock();
    mock.reset();
  });

  it("deployer can set ZKP verifier", () => {
    const result = mock.setZkpVerifier(accounts.zkpVerifier);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
  });

  it("allows deposits and updates pool", () => {
    const result = mock.deposit(5000000n);
    expect(result.ok).toBe(true);
    expect(mock.getPoolBalance().value).toBe(5000000n);
  });

  it("rejects claim submission without ZKP verifier set", () => {
    const result = mock.submitClaim(1000000n, mock.blockHeight + 100n, new Uint8Array(32), accounts.wallet_1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(110);
  });

  it("successfully submits and processes a claim", () => {
    mock.setZkpVerifier(accounts.zkpVerifier);
    mock.deposit(10000000n);

    const submit = mock.submitClaim(3000000n, mock.blockHeight + 500n, new Uint8Array(32), accounts.wallet_1);
    expect(submit.ok).toBe(true);
    const claimId = submit.value as bigint;

    const process = mock.processClaim(claimId, true, accounts.zkpVerifier);
    expect(process.ok).toBe(true);
    expect(mock.pool).toBe(7000000n);
  });

  it("rejects processing by non-verifier", () => {
    mock.setZkpVerifier(accounts.zkpVerifier);
    mock.deposit(5000000n);
    const submit = mock.submitClaim(2000000n, mock.blockHeight + 200n, new Uint8Array(32), accounts.wallet_1);
    const claimId = submit.value as bigint;

    const result = mock.processClaim(claimId, true, accounts.wallet_2);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(100);
  });

  it("prevents double-processing of claims", () => {
    mock.setZkpVerifier(accounts.zkpVerifier);
    mock.deposit(10000000n);
    const submit = mock.submitClaim(2000000n, mock.blockHeight + 300n, new Uint8Array(32), accounts.wallet_1);
    const claimId = submit.value as bigint;

    mock.processClaim(claimId, true, accounts.zkpVerifier);
    const second = mock.processClaim(claimId, true, accounts.zkpVerifier);
    expect(second.ok).toBe(false);
    expect(second.value).toBe(104);
  });

  it("enforces claim expiry", () => {
    mock.setZkpVerifier(accounts.zkpVerifier);
    mock.deposit(5000000n);
    const submit = mock.submitClaim(1000000n, mock.blockHeight + 10n, new Uint8Array(32), accounts.wallet_1);
    const claimId = submit.value as bigint;

    mock.blockHeight += 50n;
    const result = mock.processClaim(claimId, true, accounts.zkpVerifier);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(106);
  });

  it("enforces per-cycle claim limit", () => {
    mock.setZkpVerifier(accounts.zkpVerifier);
    mock.maxClaimsPerCycle = 2n;

    mock.submitClaim(1000000n, mock.blockHeight + 100n, new Uint8Array(32), accounts.wallet_1);
    mock.submitClaim(1000000n, mock.blockHeight + 100n, new Uint8Array(32), accounts.wallet_1);

    const third = mock.submitClaim(1000000n, mock.blockHeight + 100n, new Uint8Array(32), accounts.wallet_2);
    expect(third.ok).toBe(false);
    expect(third.value).toBe(109);
  });

  it("allows emergency withdrawal by owner", () => {
    mock.deposit(10000000n);
    const result = mock.emergencyWithdraw(4000000n, accounts.wallet_2, accounts.deployer);
    expect(result.ok).toBe(true);
    expect(mock.pool).toBe(6000000n);
  });

  it("rejects emergency withdrawal by non-owner", () => {
    mock.deposit(5000000n);
    const result = mock.emergencyWithdraw(2000000n, accounts.wallet_2, accounts.wallet_1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(100);
  });
});