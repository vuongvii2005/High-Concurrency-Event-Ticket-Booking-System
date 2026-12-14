# EventHub development rules

- Keep PostgreSQL as the source of truth for inventory. Reserve, confirm, and expire tickets in transactions; never sell past capacity.
- Use TypeORM migrations; keep `synchronize: false`. Never delete existing data without explicit approval.
- Keep secrets in ignored environment files. Never commit `.env` or print credentials.
- Use `CUSTOMER`, `ORGANIZER`, and `ADMIN` permissions at API boundaries. Public registration creates only `CUSTOMER` accounts.
- Simulated payments must be labelled clearly; never charge real money in the MVP.
- Run build and relevant tests after changes. Record verified results and remaining work in `docs/PROGRESS.md`.
- Do not push to GitHub without the user's permission.
