# DigiKarz: going live with the admin panel

The website and admin panel are one project.
- Website: `yourdomain.in`
- Admin panel: `yourdomain.in/#admin` (also linked as "Team Login" in the footer)

Until Supabase is connected, the admin panel runs in **demo mode** with sample data saved only in your browser. When you connect Supabase, it switches to **live mode** on its own.

---

## 1. Create the database (Supabase, free to start)
1. Go to **supabase.com** → Sign up → **New project**.
   - Name: `digikarz`
   - Region: **Mumbai (ap-south-1)**, so data stays in India
   - Set a strong database password and save it somewhere safe.
2. Open **SQL Editor** → **New query**.
3. Open the file `supabase/schema.sql` from this project. At the very bottom, change `'Your Name'` and `'you@yourdomain.com'` to your own name and work email.
4. Paste the whole file into the editor → **Run**. You should see "Success". It is safe to run again later.

## 2. Create your login
1. Supabase → **Authentication → Users → Add user → Create new user**.
2. Use **the same email** you put at the bottom of `schema.sql` and choose a password. Tick "Auto confirm user".
3. Supabase → **Authentication → Sign In / Providers → Email**: turn **off** "Allow new users to sign up". Only people you add can have logins.
4. Supabase → **Authentication → URL Configuration → Site URL**: enter your website address (e.g. `https://digikarz.in`). Password-reset emails use this.

## 3. Connect the website to the database
1. Supabase → **Project Settings → API**. Copy:
   - **Project URL**
   - **anon public** key (NOT the `service_role` key, which must never go into the website)
2. Vercel → your project → **Settings → Environment Variables**. Add:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = anon public key
3. Vercel → **Deployments → … → Redeploy**.
4. Open `yourdomain.in/#admin` and sign in with the email and password from step 2. The "DEMO" badge is gone, so you're live.

> The anon key is meant to be public. Security comes from the Row Level Security rules in `schema.sql`. Visitors can only *submit* a lead or *track* one with its reference and mobile. They can't read any data.

## 4. Add your team
Admin panel → **Team → Add member** (name, work email, role). Then in Supabase → **Authentication → Users → Add user** with the same email and a password, and share it with them privately. Ask them to change it with "Forgot password?".

| Role | Can do |
|---|---|
| Admin | Everything: leads, delete leads, products, team |
| Manager | All leads, assigning, products, export |
| Agent | Only leads assigned to them, notes, status |

When someone leaves: **Team → Edit → switch off "Can sign in"**. Their leads stay.

## 5. Day-to-day flow
1. A customer fills a form on the website: quick form, full application, card "call back" or contact page.
2. The lead appears in **Leads** as **New**, with a reference like `DK7MNX6G3`. The customer sees the same reference.
3. A manager assigns it. The agent calls or WhatsApps from the lead page (each call is logged), adds notes and sets a follow-up date.
4. The agent moves the status: Contacted → Docs pending → Sent to bank → Sanctioned / Approved → Disbursed / Card issued, or closes it as Rejected / Not interested. They record the lender and amounts.
5. The customer checks progress on the **Track Application** page using the reference and their mobile.
6. **Dashboard** shows today's leads, follow-ups due, pipeline and team performance. **Export** downloads an Excel-ready CSV.

## 6. Products
Admin panel → **Products**:
- Show or hide Personal Loan, Business Loan, Loan Against Investments or Credit Cards on the menu and home page.
- For each HDFC card: show or hide it, mark it **Popular** (home page, card match game, Popular tab) and paste your **HDFC partner apply link**.

## 7. Before launch: checklist
- [ ] Privacy Policy and Terms reviewed by a lawyer (DPDP Act), with real company details filled in
- [ ] Written OK from HDFC Bank to use its name and card details
- [ ] Grievance officer name, email and phone on the Grievance page
- [ ] Test: submit each form, see the lead in the admin, track it with the reference
- [ ] Supabase → Settings → **enable backups** (paid plans), or export leads weekly
- [ ] Later: phone OTP (e.g. MSG91) and a captcha on forms to stop spam

## Running it on a computer (optional)
```
npm install
cp .env.example .env      # paste your Supabase URL and anon key
npm run dev               # http://localhost:5173  (admin: http://localhost:5173/#admin)
npm run build             # makes dist/index.html
```

## What is NOT stored
PAN, date of birth, Aadhaar, bank details and documents are **not** saved. Documents are collected by your team through a secure channel after the call.

---

## Phase 1: partners, payouts and audit log

Already applied to the live database. For a new Supabase project, run `supabase/phase1_partners_commissions.sql` in the SQL Editor **after** `schema.sql`. It only adds things and is safe to run again.

### Lenders and payout grid
Admin panel → **Payouts → Lenders & payout grid**.
1. **Add lender** for every bank / NBFC you work with. Use exactly the same name on leads (the lead's "Lender / bank" field suggests names from this list).
2. For each lender and product, enter what they pay you: a **% of the disbursed amount**, a **flat ₹ per case** (e.g. per card issued), or both. Only admins can change rates.

### Commissions
When a lead's status becomes **Disbursed**, the database creates its commission automatically from the grid (lender name + product), plus the partner's payout if the lead has a partner. Admin panel → **Payouts → Commissions**:
- Track money from the lender: Expected → Invoiced → Received (invoice no., amount, date).
- Track partner payouts: Pending → Approved → Paid (date, UTR). Tick several rows to approve or mark paid in one go.
- **Export** gives an Excel-ready file for accounts / GST.
- Editing amounts by hand stops automatic recalculation for that commission.

### Partners (connectors / sub-DSAs)
Admin panel → **Partners → Add partner**: name, type, mobile, email, PAN, GSTIN, bank account, IFSC and **payout %** (of the disbursed amount). A partner can only be **Active** once PAN and bank details are in. On a lead, pick the **Partner** who brought it.

**Partner portal login** (admins only): open the partner → switch on **Partner portal login** → Save. Then create their login in Supabase → **Authentication → Users → Add user** with the same email, come back to the partner → **Send password link**. The partner signs in at `yourdomain/#admin` and sees only: their own leads (customer mobile shown as last 4 digits), their payouts, and a form to submit new leads with the customer's consent. They never see other leads, your commission rates or other partners.

### Audit log
Admin panel → **Audit log** (admins only). The database records every change to leads, team, partners, lenders, payout grid, commissions and products: who, when and what changed. PAN, bank account and mobile numbers are masked on screen.

### Who sees what
| | Admin | Manager | Agent | Partner |
|---|---|---|---|---|
| Partners (incl. PAN / bank) | ✔ edit | ✔ edit | – | own profile, masked |
| Payout grid (rates) | ✔ edit | view | – | – |
| Commissions | ✔ | ✔ | – | own payouts only |
| Audit log | ✔ | – | – | – |
