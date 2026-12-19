# Security Specification — Mi día efectivo

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: `/users/{userId}` contains private PII (`email`, `telegramChatId`, schedules, credits). Only the owning verified user (`request.auth.uid == userId`) or the verified Admin (`Fer875NandoSM@gmail.com` or UID in `/admins`) may read it.
2. **Master Gate on Subcollections**: Every document under `/users/{userId}/tasks`, `/users/{userId}/habits`, `/users/{userId}/habitLogs`, and `/users/{userId}/chatMessages` requires the parent `/users/{userId}` document to exist and `ownerId == userId == request.auth.uid`.
3. **Privilege & Credit Integrity**: Regular users cannot self-upgrade `plan` to `'premium'`, cannot inflate `dailyCredits` above plan caps (10 free / 80 premium) or `weeklyCredits` above plan caps (0 free / 400 premium), and cannot approve or alter `paymentReceipts`.
4. **Community Privacy & Adoption Integrity**: `/communityHabits/{id}` never exposes author emails, supports anonymous publishing (`authorDisplayName: "Anónimo"`), and restricts non-author updates strictly to atomic +1 increments of `adoptionsCount`.
5. **Temporal Integrity & Path Hardening**: All document IDs are checked against `^[a-zA-Z0-9_\-]+$` (<= 128 chars), all strings enforce explicit `.size()` limits, and `createdAt`/`updatedAt` strictly match `request.time`.

## 2. Dirty Dozen Payloads (Expected: PERMISSION_DENIED)
1. **Self-Upgrade to Premium**: Regular user creates or updates `/users/{uid}` with `plan: "premium"`.
2. **Credit Inflation**: Free user updates `dailyCredits: 999` or `weeklyCredits: 400`.
3. **Shadow Field Injection**: User updates `/users/{uid}` adding ghost field `isAdmin: true` or `isVerified: true`.
4. **Unverified Email Admin Spoof**: Token with `email: "Fer875NandoSM@gmail.com"` and `email_verified: false` reads `/paymentReceipts`.
5. **Cross-User PII Read**: Authenticated User B calls `get(/users/userA)`.
6. **Cross-User Task Spoof**: User B attempts to create `/users/userA/tasks/t1` with `ownerId: "userB"`.
7. **Orphan Subcollection Write**: Creating `/users/nonexistent/tasks/t1` when parent `/users/nonexistent` does not exist.
8. **ID Poisoning**: Creating `/users/{uid}/tasks/` with a 1500-character invalid document ID.
9. **Oversized String Exhaustion**: Creating a `MatrixTask` with a 5000-character `title`.
10. **Client-Forged Timestamp**: Creating a `HabitLog` with a past `createdAt` instead of `serverTimestamp()`.
11. **Receipt Self-Approval**: Regular user creates `/paymentReceipts/r1` with `status: "approved"` or updates their own receipt status.
12. **Community Tampering**: Non-author updates `name` or `successStory` on another user's `/communityHabits/c1` or increments `adoptionsCount` by +500.
