# MessMate — Smart Meals. Simple Management.

Multi-tenant Mess Management SaaS built for Indian college messes, hostels, PGs, tiffin kitchens, and corporate cafeterias (`INR` minor-unit ledger, `Asia/Kolkata` timezone, English/Hindi/Gujarati ready).

## Stack
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Recharts, `qrcode.react`
- **Backend**: Express (`server.ts`), Zod validation, Firebase Admin ID token verification, HMAC-SHA256 QR cryptography
- **Database**: PostgreSQL (Cloud SQL) via Drizzle ORM (`src/db/schema.ts`) across 23 tables

## Portals
- **Discover**: Live published daily menus and subscription plans
- **Customer App**: Active subscription, meal credit tracker, 120s signed QR meal pass, plan checkout, invoices, attendance history, i18n profile, and support tickets
- **Owner & Staff Console**: Multi-branch operations, transactional QR scanner & manual check-in, catalog dishes & daily menu publisher, subscription plan builder, customer/staff directory, and expense ledger
- **Super Admin Web Dashboard**: Mess approval workflow, SaaS plans & subscriptions, platform GMV/MRR analytics, payment ledger, support tickets, immutable audit logs, and CSV export

## Local Development
1. Configure environment variables (see `.env.example`).
2. Run `npm run dev` (starts Express + Vite on `http://0.0.0.0:3000`).
3. Run `npm run lint` and `npm run build` to verify TypeScript and production bundle.
