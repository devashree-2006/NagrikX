# NagrikX — Demo Environment & Role Accounts Guide

This guide documents the isolated demonstration dataset and account credentials created by `backend/scripts/seedDemo.js`.
The seed script is **strictly manual** — it never executes during server startup (`server.js`) or automatic deployments.

---

## 1. Seeding & Resetting Safely

Run from inside the `backend` folder:

```bash
# Create demo accounts, link departments, and insert missing NGX-DEMO-* complaints (idempotent)
npm run seed:demo
```

```bash
# Reset ONLY demo accounts (@nagrikx.demo) and demo complaints (NGX-DEMO-*) cleanly, then re-seed
npm run seed:demo:reset
```

Safety guards enforced by `backend/scripts/seedDemo.js`:
- Requires explicit `--confirm` flag (or `ALLOW_DEMO_SEED=true`).
- Refuses to execute when `NODE_ENV=production` unless `--force-demo` is also passed.
- Uses `upsert` / existence checks per email and `NGX-DEMO-*` ID so existing real users, real complaints, and existing departments are never overwritten or deleted.
- Demo accounts use fictional `.demo` email addresses with `notificationPreferences.email*: false` to prevent unintended external email delivery while retaining all in-app notifications.

---

## 2. Demo Login Accounts

Configure **`DEMO_SEED_PASSWORD`** privately in your backend environment (for example, in `backend/.env`) before running the seed command (`npm run seed:demo` or `npm run seed:demo:reset`). Do not hardcode or commit demo passwords.

| Portal Role Label | Backend `role` Enum | Name | Demo Email | Department / Jurisdiction | Dashboard Experience |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Platform Admin** | `admin` | Aarav Deshmukh (Demo Admin) | `demo.admin@nagrikx.demo` | Platform-wide | Admin Workspace (`AdminDashboard`) |
| **Citizen** | `citizen` | Priya Nair (Demo Citizen) | `demo.citizen@nagrikx.demo` | Mangalore | Citizen Portal (`Dashboard`) |
| **Department Authority** | `officer` | Vikram Bhat (Demo Dept Authority) | `demo.department@nagrikx.demo` | Water Supply Department · Mangalore | Department Field Console (`FieldOfficerDashboard`) |
| **Field Officer** | `field_officer` | Rohan Kulkarni (Demo Field Officer) | `demo.field@nagrikx.demo` | Public Works Department · Mangalore | Field Operations Console (`FieldOfficerDashboard`) |
| **Senior Officer** | `senior_officer` | Meera Shenoy (Demo Senior Officer) | `demo.senior@nagrikx.demo` | Public Works Department · Mangalore | Supervisory Portal (`SeniorOfficerDashboard`) |
| **District Authority** | `district_authority` | Dr. Kavita Rao (Demo District Authority) | `demo.district@nagrikx.demo` | Municipal Administration · Mangalore | District Command (`DistrictAuthorityDashboard`) |

---

## 3. Seeded Demonstration Dataset (`NGX-DEMO-0001` .. `NGX-DEMO-0011`)

| Tracking ID | Workflow State Covered | Category & Department | Assigned To / Key Features |
| :--- | :--- | :--- | :--- |
| `NGX-DEMO-0001` | Newly submitted & awaiting verification | Water Supply · Water Supply Department | Unassigned (`Submitted`), GPS coordinates |
| `NGX-DEMO-0002` | Verified & awaiting department assignment | Roads and Infrastructure · Public Works Department | Verified by Admin (`Verified`), awaiting officer |
| `NGX-DEMO-0003` | Assigned to Department Authority | Water Supply · Water Supply Department | Assigned to `demo.department@nagrikx.demo` |
| `NGX-DEMO-0004` | Assigned to Field Officer | Roads and Infrastructure · Public Works Department | Assigned to `demo.field@nagrikx.demo`, attached citizen evidence image |
| `NGX-DEMO-0005` | Work in progress | Roads and Infrastructure · Public Works Department | Assigned to `demo.field@nagrikx.demo`, inspection note + citizen info request reply |
| `NGX-DEMO-0006` | Resolved with evidence & feedback | Streetlights · Municipal Electrical Department | Resolution report + evidence, 5/5 citizen feedback |
| `NGX-DEMO-0007` | Reopened following feedback | Drainage · Drainage Department | Citizen 2/5 feedback & reopening history |
| `NGX-DEMO-0008` | Approaching SLA deadline (`Due Soon`) | Public Safety · Public Safety Department | `dueDate` ~8 hours ahead (within 24h SLA window) |
| `NGX-DEMO-0009` | Overdue SLA | Electricity · Electricity Department | `dueDate` ~14 hours past due |
| `NGX-DEMO-0010` | Escalated to Senior Officer (Level 1) | Roads and Infrastructure · Public Works Department | Assigned to `demo.field@nagrikx.demo`, visible in Senior Officer & Admin queues |
| `NGX-DEMO-0011` | Escalated to District Authority (Level 2) | Sanitation and Waste · Sanitation Department | Overdue + Critical priority in Mangalore, visible in District Authority & Admin queues |
