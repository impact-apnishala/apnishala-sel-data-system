# Apni Shala SEL Data System

An integrated web application for Apni Shala's School SEL Programme. It will collect programme data and surface answers to KQ01-KQ12.

## Version 1 routes

- `/reach` - reach, session delivery, attendance, and conversations
- `/ecosystem-and-assessment` - educator and caregiver engagement, co-facilitation, assessments, and student progress
- `/admin` - master data, academic-year setup, exports, user access, and audit logs

## Current status

The first interface prototype and initial Supabase schema are present. Dashboard values are illustrative until the Apni Shala-owned Supabase project is connected and historical data is migrated.

## Local development

```bash
npm install
npm run dev
```

Use `npx next build --webpack` for a local production build in environments where Turbopack cannot create its build worker.

## Deployment prerequisites

1. Create the `apnishala-sel-data-system` GitHub repository under the account owned by `impact@apnishala.org`.
2. Create the Vercel and Supabase projects under the same organisation ownership.
3. Add the two initial administrators: `anand@goalkeep.net` and `abhijeet.dhurve@apnishala.org`.
4. Configure Google Workspace authentication and Supabase role-based access controls.
