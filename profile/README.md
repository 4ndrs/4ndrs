# Profile generator

Copy `profile/` (except `generated/`) and [the workflow](../.github/workflows/profile.yml) into your GitHub profile repository. Add these markers to your root `README.md`.

```markdown
<!-- anime:start -->
<!-- anime:end -->

<!-- music:start -->
<!-- music:end -->
```

In **Settings → Secrets and variables → Actions**, add these repository secrets.

```text
ANILIST_USER
APPLE_PLAYLIST
APPLE_TEAM_ID
APPLE_KEY_ID
APPLE_PRIVATE_KEY
```

Run **Actions → Refresh profile** on your default branch. The workflow also runs daily at 03:17 UTC.

## License

The [MIT License](../LICENSE) covers the code, documentation, workflow, and original SVG templates. Third-party artwork and branding are excluded.
