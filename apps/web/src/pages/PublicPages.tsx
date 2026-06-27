import { FormEvent, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, BarChart3, Boxes, BriefcaseBusiness, Check, LockKeyhole, Mail, Sparkles, Users } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { apiRequest } from "../lib/api";

type PublicPlan = {
  code: string;
  name: string;
  description: string | null;
  currency: string;
  monthlyPrice: string;
  quarterlyPrice: string;
  annualPrice: string;
  features: unknown;
};

const featureList = [
  { icon: Users, title: "CRM and customer operations", body: "Track customers, leads, follow-ups, activities, and sales opportunities in one tenant-safe workspace." },
  { icon: Boxes, title: "Inventory and purchasing", body: "Manage products, suppliers, warehouses, transfers, low-stock alerts, and purchase orders." },
  { icon: BriefcaseBusiness, title: "Sales and invoicing", body: "Create orders, issue invoices, record payments, and generate customer-ready PDF documents." },
  { icon: BarChart3, title: "Accounting and reporting", body: "Follow expenses, journals, trial balances, financial performance, and operational KPIs." },
  { icon: Sparkles, title: "Governed AI insights", body: "Turn business data into recommendations with tenant isolation, budgets, approvals, and audit history." },
  { icon: LockKeyhole, title: "Enterprise security foundations", body: "Use strong RBAC, rotating sessions, MFA, passkeys, audit logs, secure storage, and production monitoring." }
];

const publicFeatureNames: Record<string, string> = {
  core_erp: "Complete CRM, inventory, sales, accounting, and employee operations",
  basic_ai: "Essential AI recommendations",
  advanced_ai: "Advanced governed AI insights",
  workflow_automation: "Workflow automation",
  email_support: "Email support",
  priority_support: "Priority support",
  premium_support: "Premium support",
  data_exports: "Secure data exports",
  enterprise_controls: "Enterprise governance and higher usage limits"
};

export function HomePage() {
  return (
    <main>
      <section className="relative flex min-h-[78vh] items-end overflow-hidden bg-slate-950">
        <img src="/ibms-dashboard.png" alt="IBMS operations dashboard" className="absolute inset-0 h-full w-full object-cover object-left-top opacity-45" />
        <div className="absolute inset-0 bg-slate-950/65" />
        <div className="relative mx-auto w-full max-w-7xl px-4 pb-16 pt-24 text-white sm:px-6 lg:px-8">
          <p className="text-sm font-semibold uppercase text-emerald-300">Intelligent business management</p>
          <h1 className="mt-4 max-w-4xl text-4xl font-semibold leading-tight sm:text-6xl">IBMS</h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-200">Run sales, customers, inventory, finance, people, and business intelligence from one secure workspace built for growing SMEs.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link className="btn-primary bg-white text-slate-950 hover:bg-slate-100" to="/login?mode=register">Start free trial <ArrowRight size={17} /></Link>
            <Link className="btn-secondary border-white/30 bg-slate-950/40 text-white hover:bg-slate-900" to="/features">Explore features</Link>
          </div>
        </div>
      </section>
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-14 sm:px-6 md:grid-cols-3 lg:px-8">
          <div><p className="text-3xl font-semibold">One workspace</p><p className="mt-2 text-sm leading-6 text-slate-600">Replace disconnected operational spreadsheets and tools.</p></div>
          <div><p className="text-3xl font-semibold">Tenant-safe</p><p className="mt-2 text-sm leading-6 text-slate-600">Permissions and organization boundaries are enforced by the API.</p></div>
          <div><p className="text-3xl font-semibold">Built to grow</p><p className="mt-2 text-sm leading-6 text-slate-600">Production-ready PostgreSQL, queues, object storage, billing, and monitoring.</p></div>
        </div>
      </section>
      <FeatureBand />
    </main>
  );
}

function FeatureBand() {
  return (
    <section className="bg-slate-50 py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl"><p className="text-sm font-semibold text-blue-700">Connected operations</p><h2 className="mt-2 text-3xl font-semibold">The system your team actually works in</h2></div>
        <div className="mt-10 grid gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 md:grid-cols-2 lg:grid-cols-3">
          {featureList.map((feature) => <article key={feature.title} className="bg-white p-6"><feature.icon size={22} className="text-blue-700" /><h3 className="mt-5 font-semibold">{feature.title}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{feature.body}</p></article>)}
        </div>
      </div>
    </section>
  );
}

export function FeaturesPage() {
  return <main><PageIntro eyebrow="Product" title="Everything your business needs to operate clearly" body="IBMS brings everyday operations and decision-making into a single accountable system." /><FeatureBand /></main>;
}

export function PricingPage() {
  const plans = useQuery({ queryKey: ["public-plans"], queryFn: async () => (await apiRequest<PublicPlan[]>("/public/plans")).data });
  return (
    <main>
      <PageIntro eyebrow="Pricing" title="Choose a term that fits your business" body="Start with a 14-day trial. Pay monthly, every three months, or annually. Billing is managed securely through Stripe." />
      <section className="pb-20">
        <div className="mx-auto grid max-w-7xl gap-4 px-4 sm:px-6 lg:grid-cols-2 lg:px-8 xl:grid-cols-4">
          {plans.isLoading ? [1, 2, 3, 4].map((key) => <div key={key} className="panel h-96 animate-pulse" />) : null}
          {plans.isError ? <p className="text-rose-700">Pricing is temporarily unavailable. Please contact sales.</p> : null}
          {plans.data?.map((plan) => {
            const features = Array.isArray(plan.features) ? plan.features.map(String) : [];
            return <article key={plan.code} className="panel flex flex-col p-6"><h2 className="text-xl font-semibold">{plan.name}</h2><p className="mt-2 min-h-12 text-sm leading-6 text-slate-600">{plan.description}</p><p className="mt-6 text-3xl font-semibold">{new Intl.NumberFormat("en-US", { style: "currency", currency: plan.currency }).format(Number(plan.monthlyPrice))}<span className="text-sm font-normal text-slate-500"> / month</span></p><p className="mt-2 text-xs text-slate-500">3 months: {new Intl.NumberFormat("en-US", { style: "currency", currency: plan.currency }).format(Number(plan.quarterlyPrice))} | 1 year: {new Intl.NumberFormat("en-US", { style: "currency", currency: plan.currency }).format(Number(plan.annualPrice))}</p><ul className="my-6 flex-1 space-y-3">{features.map((feature) => <li key={feature} className="flex gap-2 text-sm text-slate-700"><Check size={16} className="mt-0.5 shrink-0 text-emerald-600" />{publicFeatureNames[feature] ?? feature.replaceAll("_", " ")}</li>)}</ul><Link to="/login?mode=register" className="btn-primary w-full">Start free trial</Link></article>;
          })}
        </div>
      </section>
    </main>
  );
}

export function HelpPage() {
  const guides = [
    ["Getting started", "Create your organization, verify your email, complete setup, then invite your team."],
    ["Billing and subscriptions", "Select monthly, three-month, or annual billing and manage invoices and payment methods in the Stripe billing portal."],
    ["Security and access", "Assign least-privilege roles, enable MFA or passkeys, and review active sessions and audit logs."],
    ["Importing business data", "Use the inventory, CRM, employee, and accounting modules to build a clean operational source of truth."],
    ["Getting support", "Contact support with your organization slug, the time of the issue, and the request ID shown in API errors."]
  ];
  return <main><PageIntro eyebrow="Help Center" title="Start confidently and solve issues quickly" body="Practical guides for owners, administrators, managers, and employees." /><section className="mx-auto max-w-4xl px-4 pb-20 sm:px-6"><div className="divide-y divide-slate-200 border-y border-slate-200">{guides.map(([title, body]) => <article key={title} className="py-6"><h2 className="font-semibold">{title}</h2><p className="mt-2 text-sm leading-6 text-slate-600">{body}</p></article>)}</div></section></main>;
}

export function ContactPage() {
  const [ticketId, setTicketId] = useState<string | null>(null);
  const createTicket = useMutation({
    mutationFn: async (body: Record<string, unknown>) => (await apiRequest<{ id: string }>("/public/support-tickets", { method: "POST", body })).data,
    onSuccess: (ticket) => setTicketId(ticket.id)
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    createTicket.mutate(Object.fromEntries(form.entries()));
  }
  return (
    <main>
      <PageIntro eyebrow="Contact" title="Talk with the IBMS team" body="Questions about launch, billing, security, or onboarding? Send us the details and we will help." />
      <section className="mx-auto max-w-2xl px-4 pb-20 sm:px-6">
        {ticketId ? (
          <div className="panel p-6" role="status">
            <h2 className="font-semibold text-emerald-700">Your request was received.</h2>
            <p className="mt-2 text-sm text-slate-600">Support ticket: <strong>{ticketId}</strong>. A confirmation was sent to your email address.</p>
            <button className="btn-secondary mt-5" type="button" onClick={() => setTicketId(null)}>Create another request</button>
          </div>
        ) : (
          <form className="panel space-y-4 p-6" onSubmit={submit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block"><span className="mb-1 block text-sm font-medium">Name</span><input className="field" name="name" required autoComplete="name" /></label>
              <label className="block"><span className="mb-1 block text-sm font-medium">Email</span><input className="field" name="email" type="email" required autoComplete="email" /></label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block"><span className="mb-1 block text-sm font-medium">Organization name</span><input className="field" name="organizationName" autoComplete="organization" /></label>
              <label className="block"><span className="mb-1 block text-sm font-medium">Organization slug</span><input className="field" name="organizationSlug" placeholder="Shown on your sign-in screen" /></label>
            </div>
            <label className="block"><span className="mb-1 block text-sm font-medium">Category</span><select className="field" name="category" defaultValue="GENERAL"><option value="GENERAL">General</option><option value="SALES">Sales</option><option value="BILLING">Billing</option><option value="TECHNICAL">Technical</option><option value="SECURITY">Security</option><option value="PRIVACY">Privacy</option></select></label>
            <label className="block"><span className="mb-1 block text-sm font-medium">Subject</span><input className="field" name="subject" required minLength={4} /></label>
            <label className="block"><span className="mb-1 block text-sm font-medium">Message</span><textarea className="field min-h-36 py-3" name="message" required minLength={20} /></label>
            {createTicket.isError ? <p className="text-sm text-rose-700" role="alert">{createTicket.error.message}</p> : null}
            <button className="btn-primary" disabled={createTicket.isPending}><Mail size={17} />{createTicket.isPending ? "Sending request..." : "Send support request"}</button>
          </form>
        )}
      </section>
    </main>
  );
}

const legalContent: Record<string, { title: string; summary: string; sections: Array<[string, string]> }> = {
  terms: { title: "Terms of Service", summary: "The rules for using IBMS and maintaining a paid account.", sections: [["Using the service", "You must provide accurate account information, protect access credentials, and use IBMS only for lawful business purposes."], ["Subscriptions", "Paid plans renew for the selected billing term until cancelled. Plan changes, invoices, payment methods, and cancellations are managed through the billing portal."], ["Customer data", "You retain ownership of your business data and are responsible for the legality and accuracy of data entered into the service."], ["Service availability", "We operate the service using reasonable security and reliability practices. Planned maintenance and unavoidable outages may occur."]] },
  privacy: { title: "Privacy Policy", summary: "How IBMS processes account, usage, and customer-provided data.", sections: [["Data we process", "We process account details, organization settings, product usage, security logs, support communications, and the business data you choose to store."], ["Why we process data", "Data is processed to provide the service, secure accounts, handle billing, deliver support, comply with law, and improve reliability."], ["Retention and deletion", "Data is retained while your account is active and for limited periods afterward where required for security, billing, backup, or legal obligations."], ["Your choices", "Authorized administrators can manage users, export business data, and request account deletion through support."]] },
  cookies: { title: "Cookie Policy", summary: "The limited cookies used by IBMS.", sections: [["Essential cookies", "IBMS uses secure, HttpOnly session cookies required for authentication, account security, and service operation."], ["Optional analytics", "Optional analytics or marketing cookies must not be enabled without consent where applicable."]] },
  refunds: { title: "Refund Policy", summary: "How billing corrections and refund requests are handled.", sections: [["Billing corrections", "Contact support promptly if you believe a charge is incorrect. Approved refunds are returned through the original payment method."], ["Non-refundable periods", "Except where required by law or explicitly agreed, completed subscription periods are non-refundable."]] },
  cancellation: { title: "Cancellation Policy", summary: "How to stop future subscription renewals.", sections: [["How to cancel", "Organization administrators can cancel through the Stripe billing portal. Cancellation stops future renewal and access continues through the paid period unless otherwise stated."], ["Data export", "Export important data before access ends. Retention and deletion follow the Privacy Policy and applicable law."]] },
  dpa: { title: "Data Processing Agreement", summary: "Core data-processing commitments for business customers.", sections: [["Processing instructions", "IBMS processes customer personal data only to provide and secure the service, follow documented customer instructions, and meet legal obligations."], ["Security and subprocessors", "IBMS applies technical and organizational safeguards and uses vetted infrastructure providers under appropriate data-protection terms."], ["Assistance", "IBMS provides reasonable assistance for data-subject requests, security incidents, deletion, and lawful audits."]] }
};

export function LegalPage() {
  const { document = "terms" } = useParams();
  const content = legalContent[document] ?? legalContent.terms!;
  return <main><PageIntro eyebrow={`Effective June 11, 2026 · Version 2026-06-11`} title={content.title} body={content.summary} /><article className="mx-auto max-w-4xl px-4 pb-20 sm:px-6"><div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">These launch documents describe the product’s implemented practices and must be reviewed by qualified legal counsel for your company, jurisdiction, and final provider configuration before public launch.</div><div className="mt-8 divide-y divide-slate-200 border-y border-slate-200">{content.sections.map(([title, body]) => <section key={title} className="py-6"><h2 className="font-semibold">{title}</h2><p className="mt-2 text-sm leading-7 text-slate-600">{body}</p></section>)}</div></article></main>;
}

function PageIntro({ eyebrow, title, body }: { eyebrow: string; title: string; body: string }) {
  return <section className="py-16 sm:py-20"><div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8"><p className="text-sm font-semibold text-blue-700">{eyebrow}</p><h1 className="mt-3 max-w-4xl text-4xl font-semibold leading-tight sm:text-5xl">{title}</h1><p className="mt-5 max-w-2xl text-lg leading-8 text-slate-600">{body}</p></div></section>;
}
