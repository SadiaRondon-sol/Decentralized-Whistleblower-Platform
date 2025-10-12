// LeakRepository.test.ts

import { describe, it, expect, beforeEach } from "vitest";
import { bufferCV, stringAsciiCV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_HASH = 101;
const ERR_INVALID_METADATA = 102;
const ERR_INVALID_STATUS = 103;
const ERR_INVALID_ANON_ID = 105;
const ERR_LEAK_ALREADY_EXISTS = 106;
const ERR_LEAK_NOT_FOUND = 107;
const ERR_INVALID_ZKP_PROOF = 108;
const ERR_AUTHORITY_NOT_VERIFIED = 109;
const ERR_INVALID_CATEGORY = 110;
const ERR_INVALID_SENSITIVITY = 111;
const ERR_INVALID_LEAK_TYPE = 115;
const ERR_INVALID_EXPIRY = 116;
const ERR_INVALID_LOCATION = 117;
const ERR_INVALID_LANGUAGE = 118;
const ERR_INVALID_VERSION = 119;
const ERR_INVALID_ACCESS_LEVEL = 120;
const ERR_MAX_LEAKS_EXCEEDED = 114;
const ERR_INVALID_UPDATE_PARAM = 113;

interface Leak {
  hash: Uint8Array;
  metadata: string;
  timestamp: number;
  submitterAnonId: Uint8Array;
  status: string;
  category: string;
  sensitivity: number;
  leakType: string;
  expiry: number;
  location: string;
  language: string;
  version: number;
  accessLevel: number;
}

interface LeakUpdate {
  updateMetadata: string;
  updateStatus: string;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class LeakRepositoryMock {
  state: {
    nextLeakId: number;
    maxLeaks: number;
    submissionFee: number;
    authorityContract: string | null;
    leaks: Map<number, Leak>;
    leakUpdates: Map<number, LeakUpdate>;
    leaksByHash: Map<string, number>;
  } = {
    nextLeakId: 0,
    maxLeaks: 100000,
    submissionFee: 100,
    authorityContract: null,
    leaks: new Map(),
    leakUpdates: new Map(),
    leaksByHash: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  authorities: Set<string> = new Set(["ST1TEST"]);
  stxTransfers: Array<{ amount: number; from: string; to: string | null }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextLeakId: 0,
      maxLeaks: 100000,
      submissionFee: 100,
      authorityContract: null,
      leaks: new Map(),
      leakUpdates: new Map(),
      leaksByHash: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.authorities = new Set(["ST1TEST"]);
    this.stxTransfers = [];
  }

  isVerifiedAuthority(principal: string): Result<boolean> {
    return { ok: true, value: this.authorities.has(principal) };
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (this.caller === contractPrincipal) {
      return { ok: false, value: false };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: false };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setSubmissionFee(newFee: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    this.state.submissionFee = newFee;
    return { ok: true, value: true };
  }

  submitLeak(
    hash: Uint8Array,
    metadata: string,
    anonId: Uint8Array,
    zkpProof: Uint8Array,
    category: string,
    sensitivity: number,
    leakType: string,
    expiry: number,
    location: string,
    language: string,
    version: number,
    accessLevel: number
  ): Result<number> {
    if (this.state.nextLeakId >= this.state.maxLeaks) return { ok: false, value: ERR_MAX_LEAKS_EXCEEDED };
    if (hash.length !== 32) return { ok: false, value: ERR_INVALID_HASH };
    if (!metadata || metadata.length > 256) return { ok: false, value: ERR_INVALID_METADATA };
    if (anonId.length !== 32) return { ok: false, value: ERR_INVALID_ANON_ID };
    if (zkpProof.length === 0) return { ok: false, value: ERR_INVALID_ZKP_PROOF };
    if (!category || category.length > 50) return { ok: false, value: ERR_INVALID_CATEGORY };
    if (sensitivity > 10) return { ok: false, value: ERR_INVALID_SENSITIVITY };
    if (!["document", "audio", "video", "data"].includes(leakType)) return { ok: false, value: ERR_INVALID_LEAK_TYPE };
    if (expiry <= this.blockHeight) return { ok: false, value: ERR_INVALID_EXPIRY };
    if (!location || location.length > 100) return { ok: false, value: ERR_INVALID_LOCATION };
    if (!["en", "es", "fr", "de"].includes(language)) return { ok: false, value: ERR_INVALID_LANGUAGE };
    if (version <= 0) return { ok: false, value: ERR_INVALID_VERSION };
    if (accessLevel > 5) return { ok: false, value: ERR_INVALID_ACCESS_LEVEL };
    if (!this.isVerifiedAuthority(this.caller).value) return { ok: false, value: ERR_NOT_AUTHORIZED };
    const hashKey = hash.toString();
    if (this.state.leaksByHash.has(hashKey)) return { ok: false, value: ERR_LEAK_ALREADY_EXISTS };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    this.stxTransfers.push({ amount: this.state.submissionFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextLeakId;
    const leak: Leak = {
      hash,
      metadata,
      timestamp: this.blockHeight,
      submitterAnonId: anonId,
      status: "pending",
      category,
      sensitivity,
      leakType,
      expiry,
      location,
      language,
      version,
      accessLevel,
    };
    this.state.leaks.set(id, leak);
    this.state.leaksByHash.set(hashKey, id);
    this.state.nextLeakId++;
    return { ok: true, value: id };
  }

  getLeak(id: number): Leak | null {
    return this.state.leaks.get(id) || null;
  }

  updateLeak(id: number, updateMetadata: string, updateStatus: string): Result<boolean> {
    const leak = this.state.leaks.get(id);
    if (!leak) return { ok: false, value: false };
    if (this.caller !== "ST1TEST") return { ok: false, value: false };
    if (!updateMetadata || updateMetadata.length > 256) return { ok: false, value: false };
    if (!["pending", "verified", "rejected", "archived"].includes(updateStatus)) return { ok: false, value: false };

    const updated: Leak = {
      ...leak,
      metadata: updateMetadata,
      timestamp: this.blockHeight,
      status: updateStatus,
    };
    this.state.leaks.set(id, updated);
    this.state.leakUpdates.set(id, {
      updateMetadata,
      updateStatus,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  getLeakCount(): Result<number> {
    return { ok: true, value: this.state.nextLeakId };
  }

  checkLeakExistence(hash: Uint8Array): Result<boolean> {
    return { ok: true, value: this.state.leaksByHash.has(hash.toString()) };
  }
}

describe("LeakRepository", () => {
  let contract: LeakRepositoryMock;

  beforeEach(() => {
    contract = new LeakRepositoryMock();
    contract.reset();
  });

  it("submits a leak successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = new Uint8Array(32).fill(1);
    const anonId = new Uint8Array(32).fill(2);
    const zkpProof = new Uint8Array(256).fill(3);
    const result = contract.submitLeak(
      hash,
      "Test metadata",
      anonId,
      zkpProof,
      "corruption",
      5,
      "document",
      100,
      "Global",
      "en",
      1,
      3
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const leak = contract.getLeak(0);
    expect(leak?.metadata).toBe("Test metadata");
    expect(leak?.status).toBe("pending");
    expect(leak?.category).toBe("corruption");
    expect(leak?.sensitivity).toBe(5);
    expect(leak?.leakType).toBe("document");
    expect(leak?.expiry).toBe(100);
    expect(leak?.location).toBe("Global");
    expect(leak?.language).toBe("en");
    expect(leak?.version).toBe(1);
    expect(leak?.accessLevel).toBe(3);
    expect(contract.stxTransfers).toEqual([{ amount: 100, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects duplicate leak hashes", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = new Uint8Array(32).fill(1);
    const anonId = new Uint8Array(32).fill(2);
    const zkpProof = new Uint8Array(256).fill(3);
    contract.submitLeak(
      hash,
      "Test metadata",
      anonId,
      zkpProof,
      "corruption",
      5,
      "document",
      100,
      "Global",
      "en",
      1,
      3
    );
    const result = contract.submitLeak(
      hash,
      "New metadata",
      anonId,
      zkpProof,
      "fraud",
      6,
      "audio",
      200,
      "Local",
      "es",
      2,
      4
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_LEAK_ALREADY_EXISTS);
  });

  it("rejects non-authorized caller", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2FAKE";
    contract.authorities = new Set();
    const hash = new Uint8Array(32).fill(1);
    const anonId = new Uint8Array(32).fill(2);
    const zkpProof = new Uint8Array(256).fill(3);
    const result = contract.submitLeak(
      hash,
      "Test metadata",
      anonId,
      zkpProof,
      "corruption",
      5,
      "document",
      100,
      "Global",
      "en",
      1,
      3
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("parses leak metadata with Clarity", () => {
    const cv = stringAsciiCV("Test metadata");
    expect(cv.value).toBe("Test metadata");
  });

  it("rejects leak submission without authority contract", () => {
    const hash = new Uint8Array(32).fill(1);
    const anonId = new Uint8Array(32).fill(2);
    const zkpProof = new Uint8Array(256).fill(3);
    const result = contract.submitLeak(
      hash,
      "NoAuth metadata",
      anonId,
      zkpProof,
      "corruption",
      5,
      "document",
      100,
      "Global",
      "en",
      1,
      3
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("rejects invalid hash length", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = new Uint8Array(31).fill(1);
    const anonId = new Uint8Array(32).fill(2);
    const zkpProof = new Uint8Array(256).fill(3);
    const result = contract.submitLeak(
      hash,
      "Test metadata",
      anonId,
      zkpProof,
      "corruption",
      5,
      "document",
      100,
      "Global",
      "en",
      1,
      3
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_HASH);
  });

  it("rejects invalid metadata", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = new Uint8Array(32).fill(1);
    const anonId = new Uint8Array(32).fill(2);
    const zkpProof = new Uint8Array(256).fill(3);
    const result = contract.submitLeak(
      hash,
      "",
      anonId,
      zkpProof,
      "corruption",
      5,
      "document",
      100,
      "Global",
      "en",
      1,
      3
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_METADATA);
  });

  it("rejects invalid leak type", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = new Uint8Array(32).fill(1);
    const anonId = new Uint8Array(32).fill(2);
    const zkpProof = new Uint8Array(256).fill(3);
    const result = contract.submitLeak(
      hash,
      "Test metadata",
      anonId,
      zkpProof,
      "corruption",
      5,
      "invalid",
      100,
      "Global",
      "en",
      1,
      3
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_LEAK_TYPE);
  });

  it("updates a leak successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = new Uint8Array(32).fill(1);
    const anonId = new Uint8Array(32).fill(2);
    const zkpProof = new Uint8Array(256).fill(3);
    contract.submitLeak(
      hash,
      "Old metadata",
      anonId,
      zkpProof,
      "corruption",
      5,
      "document",
      100,
      "Global",
      "en",
      1,
      3
    );
    const result = contract.updateLeak(0, "New metadata", "verified");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const leak = contract.getLeak(0);
    expect(leak?.metadata).toBe("New metadata");
    expect(leak?.status).toBe("verified");
    const update = contract.state.leakUpdates.get(0);
    expect(update?.updateMetadata).toBe("New metadata");
    expect(update?.updateStatus).toBe("verified");
    expect(update?.updater).toBe("ST1TEST");
  });

  it("rejects update for non-existent leak", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.updateLeak(99, "New metadata", "verified");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("rejects update by unauthorized caller", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = new Uint8Array(32).fill(1);
    const anonId = new Uint8Array(32).fill(2);
    const zkpProof = new Uint8Array(256).fill(3);
    contract.submitLeak(
      hash,
      "Test metadata",
      anonId,
      zkpProof,
      "corruption",
      5,
      "document",
      100,
      "Global",
      "en",
      1,
      3
    );
    contract.caller = "ST3FAKE";
    const result = contract.updateLeak(0, "New metadata", "verified");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("sets submission fee successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setSubmissionFee(200);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.submissionFee).toBe(200);
    const hash = new Uint8Array(32).fill(1);
    const anonId = new Uint8Array(32).fill(2);
    const zkpProof = new Uint8Array(256).fill(3);
    contract.submitLeak(
      hash,
      "Test metadata",
      anonId,
      zkpProof,
      "corruption",
      5,
      "document",
      100,
      "Global",
      "en",
      1,
      3
    );
    expect(contract.stxTransfers).toEqual([{ amount: 200, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects submission fee change without authority contract", () => {
    const result = contract.setSubmissionFee(200);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("returns correct leak count", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash1 = new Uint8Array(32).fill(1);
    const hash2 = new Uint8Array(32).fill(4);
    const anonId = new Uint8Array(32).fill(2);
    const zkpProof = new Uint8Array(256).fill(3);
    contract.submitLeak(
      hash1,
      "Metadata1",
      anonId,
      zkpProof,
      "corruption",
      5,
      "document",
      100,
      "Global",
      "en",
      1,
      3
    );
    contract.submitLeak(
      hash2,
      "Metadata2",
      anonId,
      zkpProof,
      "fraud",
      6,
      "audio",
      200,
      "Local",
      "es",
      2,
      4
    );
    const result = contract.getLeakCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("checks leak existence correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = new Uint8Array(32).fill(1);
    const anonId = new Uint8Array(32).fill(2);
    const zkpProof = new Uint8Array(256).fill(3);
    contract.submitLeak(
      hash,
      "Test metadata",
      anonId,
      zkpProof,
      "corruption",
      5,
      "document",
      100,
      "Global",
      "en",
      1,
      3
    );
    const result = contract.checkLeakExistence(hash);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const fakeHash = new Uint8Array(32).fill(5);
    const result2 = contract.checkLeakExistence(fakeHash);
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });

  it("parses leak parameters with Clarity types", () => {
    const metadata = stringAsciiCV("Test metadata");
    const sensitivity = uintCV(5);
    const accessLevel = uintCV(3);
    expect(metadata.value).toBe("Test metadata");
    expect(sensitivity.value).toEqual(BigInt(5));
    expect(accessLevel.value).toEqual(BigInt(3));
  });

  it("rejects leak submission with empty metadata", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = new Uint8Array(32).fill(1);
    const anonId = new Uint8Array(32).fill(2);
    const zkpProof = new Uint8Array(256).fill(3);
    const result = contract.submitLeak(
      hash,
      "",
      anonId,
      zkpProof,
      "corruption",
      5,
      "document",
      100,
      "Global",
      "en",
      1,
      3
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_METADATA);
  });

  it("rejects leak submission with max leaks exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.state.maxLeaks = 1;
    const hash1 = new Uint8Array(32).fill(1);
    const hash2 = new Uint8Array(32).fill(4);
    const anonId = new Uint8Array(32).fill(2);
    const zkpProof = new Uint8Array(256).fill(3);
    contract.submitLeak(
      hash1,
      "Metadata1",
      anonId,
      zkpProof,
      "corruption",
      5,
      "document",
      100,
      "Global",
      "en",
      1,
      3
    );
    const result = contract.submitLeak(
      hash2,
      "Metadata2",
      anonId,
      zkpProof,
      "fraud",
      6,
      "audio",
      200,
      "Local",
      "es",
      2,
      4
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_LEAKS_EXCEEDED);
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2TEST");
  });

  it("rejects invalid authority contract", () => {
    contract.caller = "ST3INVALID";
    const result = contract.setAuthorityContract("ST3INVALID");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });
});