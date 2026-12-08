# DAD Sales

- [Employee portal](https://baselghanem.github.io/DAD_Sales/) — Firebase sign-in and role-scoped reporting.
- [Administration](https://baselghanem.github.io/DAD_Sales/firebase-admin/) — authorized data uploads and account management.
- The original address and installed app open the Firebase employee portal. Legacy role bookmarks also route to the protected portal. The old demonstration and workbook-based targets pages are retired.

Keep employee credentials and actual sales or target workbooks out of this public repository. Use the authorized upload flow to update Firestore. The target template is blank; it is not a production data file. Historical years are available only after their data is distributed and assigned in Firebase.

The removal of files from the current branch does not erase copies in prior commits, forks, or local clones. Do not restore those data files to the public branch.

## Employee app updates

The employee pages check the same-origin static `firebase-employee/app-release.json` at launch or when returning to the app, at most once a minute. Bump the integer `build` in the release file and all six employee pages' `dad-app-build` meta tags together for each employee-app release; do not bump only the release file. Pages validate that the current route can serve the newer version before showing Update. The check does not call Firestore, and updating does not clear sign-in or sales storage.

### Territory history in Daily Sales Update
- Upload the newest full-year Up.xlsx and choose Analyze daily update. The table previews reassignment of old movements to the current representative, keyed by area and sales team. Warehouse/master transactions (including their original representative labels) and all numeric fields stay unchanged. Only employee report attribution is reprojected.
- Use Analyze latest published Up to review an already published workbook without uploading it again. A historical year can be uploaded once. A staged historical year stays out of ordinary daily updates until its first explicit publication; already published archives still follow confirmed ownership changes. After publication, ordinary Daily Sales Update reads validated historical master chunks only when the workbook assignment or the historical release requires it. Uploading an earlier year later cannot replace the newer territory assignment.
- One recognizable representative on positive-value rows must match a unique account. Representative profiles without a team take it from the workbook; explicit profile teams must agree. A zero-match preview blocks publication. The latest Up is the only ownership source for historical reports. If an area/team is missing or has no confirmed owner, historical rows remain in applicable team/company totals without crediting any representative. Analyze lists these gaps; it never falls back to old names or maps.
- The Publish button commits affected year manifests and the territory mapping together. It does not activate accounts or expand approved years; Year access remains controlled by User Management. Review the affected years, transfers, and quota estimate before publishing. Do not put workbooks or the analyzed map in this repository.
