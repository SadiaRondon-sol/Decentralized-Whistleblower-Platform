;; LeakRepository.clar

(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-HASH u101)
(define-constant ERR-INVALID-METADATA u102)
(define-constant ERR-INVALID-STATUS u103)
(define-constant ERR-INVALID-TIMESTAMP u104)
(define-constant ERR-INVALID-ANON-ID u105)
(define-constant ERR-LEAK-ALREADY-EXISTS u106)
(define-constant ERR-LEAK-NOT-FOUND u107)
(define-constant ERR-INVALID-ZKP-PROOF u108)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u109)
(define-constant ERR-INVALID-CATEGORY u110)
(define-constant ERR-INVALID-SENSITIVITY u111)
(define-constant ERR-UPDATE-NOT-ALLOWED u112)
(define-constant ERR-INVALID-UPDATE-PARAM u113)
(define-constant ERR-MAX-LEAKS-EXCEEDED u114)
(define-constant ERR-INVALID-LEAK-TYPE u115)
(define-constant ERR-INVALID-EXPIRY u116)
(define-constant ERR-INVALID-LOCATION u117)
(define-constant ERR-INVALID-LANGUAGE u118)
(define-constant ERR-INVALID-VERSION u119)
(define-constant ERR-INVALID-ACCESS-LEVEL u120)

(define-data-var next-leak-id uint u0)
(define-data-var max-leaks uint u100000)
(define-data-var submission-fee uint u100)
(define-data-var authority-contract (optional principal) none)

(define-map leaks
  uint
  {
    hash: (buff 32),
    metadata: (string-ascii 256),
    timestamp: uint,
    submitter-anon-id: (buff 32),
    status: (string-ascii 20),
    category: (string-ascii 50),
    sensitivity: uint,
    leak-type: (string-ascii 50),
    expiry: uint,
    location: (string-ascii 100),
    language: (string-ascii 20),
    version: uint,
    access-level: uint
  }
)

(define-map leaks-by-hash
  (buff 32)
  uint)

(define-map leak-updates
  uint
  {
    update-metadata: (string-ascii 256),
    update-status: (string-ascii 20),
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-leak (id uint))
  (map-get? leaks id)
)

(define-read-only (get-leak-updates (id uint))
  (map-get? leak-updates id)
)

(define-read-only (is-leak-registered (hash (buff 32)))
  (is-some (map-get? leaks-by-hash hash))
)

(define-private (validate-hash (hash (buff 32)))
  (if (is-eq (len hash) u32)
      (ok true)
      (err ERR-INVALID-HASH))
)

(define-private (validate-metadata (metadata (string-ascii 256)))
  (if (and (> (len metadata) u0) (<= (len metadata) u256))
      (ok true)
      (err ERR-INVALID-METADATA))
)

(define-private (validate-status (status (string-ascii 20)))
  (if (or (is-eq status "pending") (is-eq status "verified") (is-eq status "rejected") (is-eq status "archived"))
      (ok true)
      (err ERR-INVALID-STATUS))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-anon-id (anon-id (buff 32)))
  (if (is-eq (len anon-id) u32)
      (ok true)
      (err ERR-INVALID-ANON-ID))
)

(define-private (validate-category (category (string-ascii 50)))
  (if (and (> (len category) u0) (<= (len category) u50))
      (ok true)
      (err ERR-INVALID-CATEGORY))
)

(define-private (validate-sensitivity (sensitivity uint))
  (if (<= sensitivity u10)
      (ok true)
      (err ERR-INVALID-SENSITIVITY))
)

(define-private (validate-leak-type (leak-type (string-ascii 50)))
  (if (or (is-eq leak-type "document") (is-eq leak-type "audio") (is-eq leak-type "video") (is-eq leak-type "data"))
      (ok true)
      (err ERR-INVALID-LEAK-TYPE))
)

(define-private (validate-expiry (expiry uint))
  (if (> expiry block-height)
      (ok true)
      (err ERR-INVALID-EXPIRY))
)

(define-private (validate-location (loc (string-ascii 100)))
  (if (and (> (len loc) u0) (<= (len loc) u100))
      (ok true)
      (err ERR-INVALID-LOCATION))
)

(define-private (validate-language (lang (string-ascii 20)))
  (if (or (is-eq lang "en") (is-eq lang "es") (is-eq lang "fr") (is-eq lang "de"))
      (ok true)
      (err ERR-INVALID-LANGUAGE))
)

(define-private (validate-version (version uint))
  (if (> version u0)
      (ok true)
      (err ERR-INVALID-VERSION))
)

(define-private (validate-access-level (level uint))
  (if (<= level u5)
      (ok true)
      (err ERR-INVALID-ACCESS-LEVEL))
)

(define-private (validate-zkp-proof (proof (buff 256)))
  (if (> (len proof) u0)
      (ok true)
      (err ERR-INVALID-ZKP-PROOF))
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p tx-sender))
      (ok true)
      (err ERR-NOT-AUTHORIZED))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-leaks (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-MAX-LEAKS-EXCEEDED))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-leaks new-max)
    (ok true)
  )
)

(define-public (set-submission-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-UPDATE-PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set submission-fee new-fee)
    (ok true)
  )
)

(define-public (submit-leak
  (hash (buff 32))
  (metadata (string-ascii 256))
  (anon-id (buff 32))
  (zkp-proof (buff 256))
  (category (string-ascii 50))
  (sensitivity uint)
  (leak-type (string-ascii 50))
  (expiry uint)
  (location (string-ascii 100))
  (language (string-ascii 20))
  (version uint)
  (access-level uint)
)
  (let (
        (next-id (var-get next-leak-id))
        (current-max (var-get max-leaks))
        (authority (var-get authority-contract))
      )
    (asserts! (< next-id current-max) (err ERR-MAX-LEAKS-EXCEEDED))
    (try! (validate-hash hash))
    (try! (validate-metadata metadata))
    (try! (validate-anon-id anon-id))
    (try! (validate-zkp-proof zkp-proof))
    (try! (validate-category category))
    (try! (validate-sensitivity sensitivity))
    (try! (validate-leak-type leak-type))
    (try! (validate-expiry expiry))
    (try! (validate-location location))
    (try! (validate-language language))
    (try! (validate-version version))
    (try! (validate-access-level access-level))
    (asserts! (is-none (map-get? leaks-by-hash hash)) (err ERR-LEAK-ALREADY-EXISTS))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? (var-get submission-fee) tx-sender authority-recipient))
    )
    (map-set leaks next-id
      {
        hash: hash,
        metadata: metadata,
        timestamp: block-height,
        submitter-anon-id: anon-id,
        status: "pending",
        category: category,
        sensitivity: sensitivity,
        leak-type: leak-type,
        expiry: expiry,
        location: location,
        language: language,
        version: version,
        access-level: access-level
      }
    )
    (map-set leaks-by-hash hash next-id)
    (var-set next-leak-id (+ next-id u1))
    (print { event: "leak-submitted", id: next-id })
    (ok next-id)
  )
)

(define-public (update-leak
  (leak-id uint)
  (update-metadata (string-ascii 256))
  (update-status (string-ascii 20))
)
  (let ((leak (map-get? leaks leak-id)))
    (match leak
      l
        (begin
          (asserts! (is-eq tx-sender (as-contract tx-sender)) (err ERR-NOT-AUTHORIZED))
          (try! (validate-metadata update-metadata))
          (try! (validate-status update-status))
          (map-set leaks leak-id
            {
              hash: (get hash l),
              metadata: update-metadata,
              timestamp: block-height,
              submitter-anon-id: (get submitter-anon-id l),
              status: update-status,
              category: (get category l),
              sensitivity: (get sensitivity l),
              leak-type: (get leak-type l),
              expiry: (get expiry l),
              location: (get location l),
              language: (get language l),
              version: (get version l),
              access-level: (get access-level l)
            }
          )
          (map-set leak-updates leak-id
            {
              update-metadata: update-metadata,
              update-status: update-status,
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "leak-updated", id: leak-id })
          (ok true)
        )
      (err ERR-LEAK-NOT-FOUND)
    )
  )
)

(define-public (get-leak-count)
  (ok (var-get next-leak-id))
)

(define-public (check-leak-existence (hash (buff 32)))
  (ok (is-leak-registered hash))
)