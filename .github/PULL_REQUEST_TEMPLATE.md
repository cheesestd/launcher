## What and why

<!-- Which problem the change solves. A link to the issue, if there is one. -->

## How you checked

<!-- OS, build, scenario. For interface changes, a screenshot
     (for theming, light and dark theme). -->

## Checklist

- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `cargo clippy --all-targets -- -D warnings` in `src-tauri`
- [ ] `cargo test` in `src-tauri`
- [ ] `cargo test` in `installer` (if the installer changed)
- [ ] I checked by hand and described above how
- [ ] A screenshot is attached (for interface changes)
- [ ] The user data format did not change, or the change is described and there is a migration
