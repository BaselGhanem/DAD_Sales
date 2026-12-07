# DAD Sales

- [Employee portal](https://baselghanem.github.io/DAD_Sales/) — Firebase sign-in and role-scoped reporting.
- [Administration](https://baselghanem.github.io/DAD_Sales/firebase-admin/) — authorized data uploads and account management.
- The original address and installed app open the Firebase employee portal. Legacy role bookmarks also route to the protected portal. The old demonstration and workbook-based targets pages are retired.

Keep employee credentials and actual sales or target workbooks out of this public repository. Use the authorized upload flow to update Firestore. The target template is blank; it is not a production data file. Historical years are available only after their data is distributed and assigned in Firebase.

The removal of files from the current branch does not erase copies in prior commits, forks, or local clones. Do not restore those data files to the public branch.

## Employee app updates

The employee pages check the same-origin static `firebase-employee/app-release.json` at launch or when returning to the app, at most once a minute. Bump the integer `build` in the release file and all six employee pages' `dad-app-build` meta tags together for each employee-app release; do not bump only the release file. Pages validate that the current route can serve the newer version before showing Update. The check does not call Firestore, and updating does not clear sign-in or sales storage.
