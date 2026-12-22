# KinoFrame Security Specification

## 1. Data Invariants
- `/users/{userId}` stores email PII and is strictly readable/writable only by `request.auth.uid == userId`. No listing allowed.
- `/users/{userId}/likes`, `/watchLater`, `/history`, `/subscriptions` are strictly owner-scoped. `userId` in payload must equal path `{userId}` and `request.auth.uid`.
- `/videos/{videoId}` must have `visibility == 'public'`, valid `ownerId == request.auth.uid` on create, bounded string lengths, and server timestamp `request.time`.
- `/videos/{videoId}/comments/{commentId}` must match its parent `videoId`, verify `exists(/databases/$(database)/documents/videos/$(videoId))`, and lock `authorId == request.auth.uid`.
- Only the video owner can edit metadata or delete a video; only the comment author can edit text or delete a comment.
- All document IDs match `^[a-zA-Z0-9_\-]+$` and are `<= 128` characters.

## 2. Dirty Dozen Malicious Payloads
1. **Cross-user PII read**: User B attempts `get /users/userA`. Expected: `PERMISSION_DENIED`.
2. **User list scrape**: Attacker attempts `list /users`. Expected: `PERMISSION_DENIED`.
3. **Owner spoofing on video create**: User B creates `/videos/vid1` with `ownerId: "userA"`. Expected: `PERMISSION_DENIED`.
4. **Shadow field injection on video create**: User adds `isAdmin: true` or `featuredOverride: true`. Expected: `PERMISSION_DENIED`.
5. **Client timestamp forgery on comment create**: User sets `createdAt` to a past timestamp instead of `request.time`. Expected: `PERMISSION_DENIED`.
6. **Comment parent mismatch**: User writes `/videos/vid1/comments/c1` with `videoId: "vid2"`. Expected: `PERMISSION_DENIED`.
7. **Unauthorized video delete**: User B attempts to delete User A's video. Expected: `PERMISSION_DENIED`.
8. **Unauthorized comment edit**: User B modifies `text` on User A's comment. Expected: `PERMISSION_DENIED`.
9. **Oversized ID poisoning**: Attacker creates `/videos/` with a 1000-character document ID. Expected: `PERMISSION_DENIED`.
10. **View count inflation spike**: User jumps `viewsCount` from `10` to `999999` in one update. Expected: `PERMISSION_DENIED`.
11. **Unverified email write**: User with `email_verified == false` tries to create a video or comment. Expected: `PERMISSION_DENIED`.
12. **Private subcollection hijack**: User B attempts to add a document under `/users/userA/watchLater/vid1`. Expected: `PERMISSION_DENIED`.
