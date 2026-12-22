# OdontoConnect Security Specification

## 1. Data Invariants
1. **Role Integrity**: Users registering via `/users/{userId}` cannot self-assign `role: "admin"` or modify `role` after creation. Admin privileges require verified email matching the owner email or explicit entry in `/admins/{uid}`.
2. **Private Dentist Verification & LGPD Protection**: Dentist CPF (stored strictly masked in `dentistProfile.cpfMasked`), personal contact details, private uploaded documents, Gemini OCR dossiers, CFO official registry logs, and full verification history in `/verifications/{id}` can ONLY be read by the clinic owner (`ownerId == request.auth.uid`) or an authorized Admin. Private files in Firebase Storage (`/clinics/{clinicId}/private_docs/{ownerUid}/...`) are never exposed via public URLs and are read in-session only by owner or Admin via `getBlob`.
3. **Human-Only Approval & Zero Simulated Official Lookups**: Only an authorized Admin can set `verificationStatus: "aprovado"`, `clinicVerifiedBadge: true`, or `rtVerifiedBadge: true` on `/clinics/{clinicId}` or log `officialCheck` / `approvedBy` / `approvedAt` on `/verifications/{id}`. Gemini AI never auto-approves, and no simulated official CRO/CFO API responses exist.
4. **Atomic Slot Locking (Anti-Double-Booking)**: An appointment creation on `/appointments/{appointmentId}` MUST atomically create `/clinics/{clinicId}/slot_locks/{slotKey}` (`!exists(...)` prior, `existsAfter(...)` in same batch/transaction), guaranteeing two patients cannot reserve the same slot.
5. **Single Plan & Payment Security**: Subscription plan `completo` (R$ 49,99/mês) requires `status == 'active'` for clinic operations and staff management. Payment method preference (`pix` | `credit_card` | `pending_setup`) never accepts or stores credit card numbers, PAN, or CVV in Firestore.
6. **Verified Reviews Only**: A review on `/reviews/{reviewId}` requires an existing `completed` appointment belonging to `request.auth.uid`.
7. **Admin Audit Trail**: `/admin_logs/{logId}` is strictly append-only by verified Admins; updates and deletes are forbidden.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Escalation**: Patient creates `/users/u1` with `{ role: "admin" }` -> MUST return `PERMISSION_DENIED`.
2. **Role Mutation Attack**: Patient updates `/users/u1` adding `role: "clinic_owner"` -> MUST return `PERMISSION_DENIED`.
3. **Cross-Clinic Document Snooping**: Clinic B reads `/verifications/clinicA_verif` -> MUST return `PERMISSION_DENIED`.
4. **Self-Verification Badge Spoof**: Clinic A updates `/clinics/clinicA` with `{ clinicVerifiedBadge: true, verificationStatus: "aprovado" }` -> MUST return `PERMISSION_DENIED`.
5. **Official Check Forgery**: Clinic A updates `/verifications/v1` trying to inject `officialCheck` or `approvedBy` -> MUST return `PERMISSION_DENIED`.
6. **Double-Booking Race Condition**: Patient 2 creates `/appointments/apt2` without creating/locking `/clinics/c1/slot_locks/{slotKey}` or when lock exists -> MUST return `PERMISSION_DENIED`.
7. **Appointment Hijacking**: Patient 2 reads or cancels `/appointments/apt1` belonging to Patient 1 -> MUST return `PERMISSION_DENIED`.
8. **Fake Review Without Completed Visit**: Patient creates `/reviews/rev1` referencing a `pending` or non-existent appointment -> MUST return `PERMISSION_DENIED`.
9. **ID Poisoning (Resource Exhaustion)**: User creates `/clinics/` with a 500-character invalid ID -> MUST return `PERMISSION_DENIED`.
10. **Blanket User List Scraping**: Unprivileged user runs `list` on `/users` -> MUST return `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Clinic creates `/appointments/apt1` with `createdAt: "2020-01-01"` instead of `request.time` -> MUST return `PERMISSION_DENIED`.
12. **Admin Log Tampering**: User or Admin attempts to `delete` or `update` `/admin_logs/log1` -> MUST return `PERMISSION_DENIED`.
