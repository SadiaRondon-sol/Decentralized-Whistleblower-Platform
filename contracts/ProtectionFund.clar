(define-constant CONTRACT-OWNER tx-sender)

(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INSUFFICIENT-BALANCE u101)
(define-constant ERR-INVALID-AMOUNT u102)
(define-constant ERR-CLAIM-NOT-FOUND u103)
(define-constant ERR-CLAIM-ALREADY-PROCESSED u104)
(define-constant ERR-PROOF-VERIFICATION-FAILED u105)
(define-constant ERR-CLAIM-EXPIRED u106)
(define-constant ERR-INSUFFICIENT-POOL u107)
(define-constant ERR-INVALID-CLAIM-ID u108)
(define-constant ERR-MAX-CLAIMS-REACHED u109)
(define-constant ERR-ZKP-CONTRACT-NOT-SET u110)

(define-data-var protection-pool uint u0)
(define-data-var zkp-verifier-contract (optional principal) none)
(define-data-var claim-nonce uint u0)
(define-data-var max-claims-per-cycle uint u100)
(define-data-var current-cycle uint u0)
(define-data-var cycle-length uint u1440)

(define-map claims
  uint
  {
    claimant: principal,
    amount: uint,
    created-at: uint,
    expires-at: uint,
    processed: bool,
    proof-hash: (buff 32)
  }
)

(define-map cycle-claim-count uint uint)

(define-read-only (get-pool-balance)
  (ok (var-get protection-pool))
)

(define-read-only (get-zkp-verifier)
  (var-get zkp-verifier-contract)
)

(define-read-only (get-claim (claim-id uint))
  (map-get? claims claim-id)
)

(define-read-only (get-current-cycle)
  (var-get current-cycle)
)

(define-read-only (get-cycle-claim-count (cycle uint))
  (default-to u0 (map-get? cycle-claim-count cycle))
)

(define-public (set-zkp-verifier (verifier principal))
  (begin
    (asserts! (is-eq tx-sender CONTRACT-OWNER) (err ERR-NOT-AUTHORIZED))
    (var-set zkp-verifier-contract (some verifier))
    (ok true)
  )
)

(define-public (update-cycle-length (new-length uint))
  (begin
    (asserts! (is-eq tx-sender CONTRACT-OWNER) (err ERR-NOT-AUTHORIZED))
    (asserts! (> new-length u0) (err ERR-INVALID-AMOUNT))
    (var-set cycle-length new-length)
    (ok true)
  )
)

(define-public (deposit (amount uint))
  (begin
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (try! (stx-transfer? amount tx-sender (as-contract tx-sender)))
    (var-set protection-pool (+ (var-get protection-pool) amount))
    (print {event: "deposit", sender: tx-sender, amount: amount})
    (ok amount)
  )
)

(define-private (advance-cycle-if-needed)
  (let (
    (current-height block-height)
    (cycle-start (* (var-get current-cycle) (var-get cycle-length)))
  )
    (if (>= current-height (+ cycle-start (var-get cycle-length)))
      (let ((new-cycle (/ current-height (var-get cycle-length))))
        (var-set current-cycle new-cycle)
        (map-set cycle-claim-count new-cycle u0)
        true)
      false)
  )
)

(define-public (submit-claim (amount uint) (expires-in uint) (proof-hash (buff 32)))
  (let (
    (claim-id (var-get claim-nonce))
    (current-cycle-num (var-get current-cycle))
    (claim-count (get-cycle-claim-count current-cycle-num))
  )
    (advance-cycle-if-needed)
    (asserts! (is-some (var-get zkp-verifier-contract)) (err ERR-ZKP-CONTRACT-NOT-SET))
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (asserts! (> expires-in block-height) (err ERR-INVALID-AMOUNT))
    (asserts! (< claim-count (var-get max-claims-per-cycle)) (err ERR-MAX-CLAIMS-REACHED))
    (map-set claims claim-id
      {
        claimant: tx-sender,
        amount: amount,
        created-at: block-height,
        expires-at: expires-in,
        processed: false,
        proof-hash: proof-hash
      }
    )
    (map-set cycle-claim-count current-cycle-num (+ claim-count u1))
    (var-set claim-nonce (+ claim-id u1))
    (print {event: "claim-submitted", claim-id: claim-id, claimant: tx-sender})
    (ok claim-id)
  )
)

(define-public (process-claim (claim-id uint) (verified bool))
  (let (
    (claim-opt (map-get? claims claim-id))
    (verifier (unwrap! (var-get zkp-verifier-contract) (err ERR-ZKP-CONTRACT-NOT-SET)))
  )
    (asserts! (is-eq tx-sender verifier) (err ERR-NOT-AUTHORIZED))
    (match claim-opt
      claim
        (begin
          (asserts! (not (get processed claim)) (err ERR-CLAIM-ALREADY-PROCESSED))
          (asserts! (<= block-height (get expires-at claim)) (err ERR-CLAIM-EXPIRED))
          (asserts! verified (err ERR-PROOF-VERIFICATION-FAILED))
          (asserts! (>= (var-get protection-pool) (get amount claim)) (err ERR-INSUFFICIENT-POOL))
          (try! (as-contract (stx-transfer? (get amount claim) tx-sender (get claimant claim))))
          (var-set protection-pool (- (var-get protection-pool) (get amount claim)))
          (map-set claims claim-id (merge claim {processed: true}))
          (print {event: "claim-processed", claim-id: claim-id, amount: (get amount claim)})
          (ok true)
        )
      (err ERR-CLAIM-NOT-FOUND)
    )
  )
)

(define-public (emergency-withdraw (amount uint) (recipient principal))
  (begin
    (asserts! (is-eq tx-sender CONTRACT-OWNER) (err ERR-NOT-AUTHORIZED))
    (asserts! (<= amount (var-get protection-pool)) (err ERR-INSUFFICIENT-POOL))
    (try! (as-contract (stx-transfer? amount tx-sender recipient)))
    (var-set protection-pool (- (var-get protection-pool) amount))
    (ok true)
  )
)

(define-public (get-next-claim-id)
  (ok (var-get claim-nonce))
)