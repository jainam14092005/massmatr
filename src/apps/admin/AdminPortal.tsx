import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Search } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { formatINR } from '../../../packages/shared-utils/index.ts';
import type { AuthSessionContext } from '../../../packages/shared-types/index.ts';
import {
  EmptyState,
  LoadingRows,
  StatTile,
  StatusText,
} from '../../components/UiPrimitives.tsx';

interface AdminOverviewPayload {
  metrics: {
    totalMesses: number;
    approvedMesses: number;
    pendingApprovals: number;
    totalCustomers: number;
    totalMealsServed: number;
    saasRevenuePaise: number;
    customerGmvPaise: number;
  };
  messes: Array<{
    id: string;
    name: string;
    slug: string;
    businessType: string;
    city: string;
    state: string;
    gstin: string | null;
    approvalStatus: string;
    ownerName: string;
    ownerEmail: string;
    createdAt: string;
  }>;
  saasPlans: Array<{
    id: string;
    name: string;
    code: string;
    description: string;
    billingCycle: string;
    pricePaise: number;
    maxBranches: number;
    maxCustomers: number;
    features: string[];
  }>;
  messSubscriptions: Array<{
    id: string;
    messName: string;
    planName: string;
    billingCycle: string;
    status: string;
    pricePaise: number;
    startDate: string;
    endDate: string;
  }>;
  transactions: Array<{
    id: string;
    paymentScope: string;
    gateway: string;
    razorpayPaymentId: string | null;
    amountPaise: number;
    status: string;
    createdAt: string;
  }>;
  tickets: Array<{
    id: string;
    subject: string;
    description: string;
    category: string;
    priority: string;
    status: string;
    resolutionNotes: string | null;
    requesterEmail: string;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: string;
    actorEmail: string | null;
    actorRole: string;
    action: string;
    entityType: string;
    entityId: string | null;
    createdAt: string;
  }>;
}

type AdminTab = 'overview' | 'messes' | 'saas' | 'transactions' | 'tickets' | 'audit';

export function AdminPortal({ session }: { session: AuthSessionContext }) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Search & filter
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const isSuperAdmin = session.profile.platformRole === 'super_admin';

  const loadAdmin = async () => {
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/overview');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load admin overview');
      setData(json);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAdmin();
  }, [isSuperAdmin]);

  const filteredMesses = useMemo(() => {
    if (!data) return [];
    return data.messes.filter((m) => {
      const matchesQuery =
        !searchQuery ||
        m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.city.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.ownerEmail.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStatus =
        statusFilter === 'all' || m.approvalStatus === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [data, searchQuery, statusFilter]);

  const chartData = useMemo(() => {
    if (!data) return [];
    return [
      {
        label: 'SaaS Revenue',
        amountRupees: Math.round(data.metrics.saasRevenuePaise / 100),
      },
      {
        label: 'Customer GMV',
        amountRupees: Math.round(data.metrics.customerGmvPaise / 100),
      },
    ];
  }, [data]);

  const handleUpdateApproval = async (
    messId: string,
    approvalStatus: 'approved' | 'suspended',
  ) => {
    setError(null);
    try {
      const res = await authFetch(`/api/admin/messes/${messId}/approval`, {
        method: 'PATCH',
        body: JSON.stringify({ approvalStatus }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Approval update failed');
      setNotice(`Business "${json.mess.name}" marked ${approvalStatus}.`);
      await loadAdmin();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleResolveTicket = async (
    ticketId: string,
    status: 'in_progress' | 'resolved',
  ) => {
    setError(null);
    try {
      const res = await authFetch(`/api/admin/tickets/${ticketId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          resolutionNotes:
            status === 'resolved'
              ? 'Verified and resolved by Super Admin.'
              : 'Assigned for review.',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Ticket update failed');
      setNotice(`Ticket status updated to ${status}.`);
      await loadAdmin();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ticket update failed');
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const rows = [
      ['Mess Name', 'City', 'Type', 'Owner Email', 'Status', 'GSTIN'],
      ...filteredMesses.map((m) => [
        m.name,
        m.city,
        m.businessType,
        m.ownerEmail,
        m.approvalStatus,
        m.gstin || '',
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'messmate-businesses.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!isSuperAdmin) {
    return (
      <EmptyState
        title="Super Admin privileges required"
        description="Super Admin authorization is enforced server-side in PostgreSQL. Activate Pilot Sandbox from the top banner if you want to evaluate the Super Admin dashboard."
      />
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="bg-white border border-[#E2DDD0] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="text-xs text-[#5A605D]">
            Super Admin Console · Server-Verified Role
          </div>
          <h1 className="text-lg font-bold text-[#183C32]">
            MessMate Platform Operations
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F6F3EA] rounded-lg border border-[#E2DDD0]">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'messes', label: 'Mess Businesses' },
              { id: 'saas', label: 'SaaS Plans' },
              { id: 'transactions', label: 'Transactions' },
              { id: 'tickets', label: 'Support Tickets' },
              { id: 'audit', label: 'Audit Logs' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === item.id
                  ? 'bg-[#183C32] text-[#F6F3EA]'
                  : 'text-[#464C49] hover:text-[#183C32]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="bg-[#FDF2F2] border border-[#E6B8B8] text-[#8E2424] rounded-xl px-4 py-3 text-sm">
          {error}
        </div>
      ) : null}

      {notice ? (
        <div className="bg-[#EEF4EE] border border-[#B8CEB8] text-[#183C32] rounded-xl px-4 py-3 text-sm flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {loading || !data ? (
        <LoadingRows rows={6} />
      ) : (
        <>
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatTile
                  label="Mess Businesses"
                  value={data.metrics.totalMesses}
                  hint={`${data.metrics.approvedMesses} approved · ${data.metrics.pendingApprovals} pending`}
                />
                <StatTile
                  label="Platform Customers"
                  value={data.metrics.totalCustomers}
                  hint={`${data.metrics.totalMealsServed} meals served`}
                />
                <StatTile
                  label="SaaS Billing Revenue"
                  value={formatINR(data.metrics.saasRevenuePaise)}
                  hint="B2B owner subscriptions"
                />
                <StatTile
                  label="Customer Meal GMV"
                  value={formatINR(data.metrics.customerGmvPaise)}
                  hint="Processed across messes"
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 bg-white border border-[#E2DDD0] rounded-2xl p-6">
                  <h2 className="text-base font-bold text-[#183C32] mb-4">
                    Platform Revenue vs. Customer GMV (INR)
                  </h2>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#ECE7DA" />
                        <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                        <YAxis tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="amountRupees" fill="#183C32" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-6 bg-white border border-[#E2DDD0] rounded-2xl p-6">
                  <h2 className="text-base font-bold text-[#183C32] mb-4">
                    Pending Business Approvals
                  </h2>
                  {data.messes.filter((m) => m.approvalStatus === 'pending').length ===
                  0 ? (
                    <p className="text-sm text-[#5A605D]">
                      All submitted mess businesses have been reviewed.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#ECE7DA]">
                      {data.messes
                        .filter((m) => m.approvalStatus === 'pending')
                        .map((m) => (
                          <div
                            key={m.id}
                            className="py-3 flex items-center justify-between gap-4"
                          >
                            <div>
                              <div className="text-sm font-semibold text-[#183C32]">
                                {m.name}
                              </div>
                              <div className="text-xs text-[#5A605D]">
                                {m.city}, {m.state} · {m.ownerEmail}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleUpdateApproval(m.id, 'approved')}
                              className="px-3 py-1.5 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold cursor-pointer"
                            >
                              Approve
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'messes' && (
            <div className="bg-white border border-[#E2DDD0] rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-[#5A605D] absolute left-3 top-2.5" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search mess, city, or owner email..."
                    className="w-full pl-9 pr-3 py-2 border border-[#E2DDD0] rounded-lg text-xs bg-[#FAF8F2]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="border border-[#E2DDD0] rounded-lg px-3 py-2 text-xs bg-[#FAF8F2]"
                  >
                    <option value="all">All Statuses</option>
                    <option value="approved">Approved</option>
                    <option value="pending">Pending</option>
                    <option value="suspended">Suspended</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E2DDD0] text-xs font-semibold text-[#183C32] hover:bg-[#F6F3EA] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export CSV
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2DDD0] text-[#5A605D]">
                      <th className="py-2 pr-3 font-medium">Business</th>
                      <th className="py-2 pr-3 font-medium">Owner</th>
                      <th className="py-2 pr-3 font-medium">Category</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE7DA]">
                    {filteredMesses.map((m) => (
                      <tr key={m.id}>
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-[#183C32]">{m.name}</div>
                          <div className="text-[#5A605D]">
                            {m.city}, {m.state}
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          <div>{m.ownerName}</div>
                          <div className="text-[#5A605D]">{m.ownerEmail}</div>
                        </td>
                        <td className="py-3 pr-3 capitalize">
                          {m.businessType.replace('_', ' ')}
                        </td>
                        <td className="py-3 pr-3">
                          <StatusText status={m.approvalStatus} />
                        </td>
                        <td className="py-3 text-right space-x-2">
                          {m.approvalStatus !== 'approved' ? (
                            <button
                              type="button"
                              onClick={() => handleUpdateApproval(m.id, 'approved')}
                              className="px-2.5 py-1 rounded bg-[#183C32] text-[#F6F3EA] font-semibold cursor-pointer"
                            >
                              Approve
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleUpdateApproval(m.id, 'suspended')}
                              className="px-2.5 py-1 rounded border border-[#E2DDD0] text-[#8E2424] font-semibold cursor-pointer"
                            >
                              Suspend
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'saas' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {data.saasPlans.map((p) => (
                  <div
                    key={p.id}
                    className="bg-white border border-[#E2DDD0] rounded-2xl p-6"
                  >
                    <div className="text-xs font-mono text-[#5A605D]">
                      {p.code} · {p.billingCycle}
                    </div>
                    <h3 className="mt-1.5 text-lg font-bold text-[#183C32]">{p.name}</h3>
                    <div className="mt-2 text-2xl font-bold text-[#183C32] tabular-nums">
                      {formatINR(p.pricePaise)}
                    </div>
                    <p className="mt-2 text-xs text-[#5A605D]">{p.description}</p>
                    <div className="mt-3 text-xs text-[#292D2B]">
                      Up to {p.maxBranches} branches · {p.maxCustomers} customers
                    </div>
                  </div>
                ))}
              </div>

              <div className="bg-white border border-[#E2DDD0] rounded-2xl p-6">
                <h2 className="text-base font-bold text-[#183C32] mb-4">
                  Active Mess SaaS Subscriptions
                </h2>
                <div className="divide-y divide-[#ECE7DA]">
                  {data.messSubscriptions.map((sub) => (
                    <div
                      key={sub.id}
                      className="py-3 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-semibold text-[#183C32]">{sub.messName}</div>
                        <div className="text-[#5A605D]">
                          {sub.planName} ({sub.billingCycle}) · <StatusText status={sub.status} />
                        </div>
                      </div>
                      <div className="font-mono font-semibold text-[#183C32] tabular-nums">
                        {formatINR(sub.pricePaise)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'transactions' && (
            <div className="bg-white border border-[#E2DDD0] rounded-2xl p-6">
              <h2 className="text-base font-bold text-[#183C32] mb-4">
                Platform &amp; Customer Payment Ledger
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2DDD0] text-[#5A605D]">
                      <th className="py-2 pr-3 font-medium">Payment Ref</th>
                      <th className="py-2 pr-3 font-medium">Scope</th>
                      <th className="py-2 pr-3 font-medium">Gateway</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 text-right font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE7DA]">
                    {data.transactions.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2.5 pr-3 font-mono">
                          {t.razorpayPaymentId || t.id.slice(0, 14)}
                        </td>
                        <td className="py-2.5 pr-3 capitalize">
                          {t.paymentScope.replace('_', ' ')}
                        </td>
                        <td className="py-2.5 pr-3 capitalize">{t.gateway}</td>
                        <td className="py-2.5 pr-3">
                          <StatusText status={t.status} />
                        </td>
                        <td className="py-2.5 text-right font-mono font-semibold tabular-nums">
                          {formatINR(t.amountPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'tickets' && (
            <div className="bg-white border border-[#E2DDD0] rounded-2xl p-6 space-y-4">
              <h2 className="text-base font-bold text-[#183C32]">
                Support Tickets ({data.tickets.length})
              </h2>
              <div className="divide-y divide-[#ECE7DA]">
                {data.tickets.map((t) => (
                  <div
                    key={t.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-xs text-[#5A605D]">
                        <StatusText status={t.status} />
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{t.priority} priority</span>
                        <span aria-hidden="true">·</span>
                        <span>{t.requesterEmail}</span>
                      </div>
                      <div className="mt-1 text-sm font-semibold text-[#183C32]">
                        {t.subject}
                      </div>
                      <p className="mt-0.5 text-xs text-[#5A605D]">{t.description}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {t.status !== 'resolved' ? (
                        <button
                          type="button"
                          onClick={() => handleResolveTicket(t.id, 'resolved')}
                          className="px-3 py-1.5 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold cursor-pointer"
                        >
                          Mark Resolved
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'audit' && (
            <div className="bg-white border border-[#E2DDD0] rounded-2xl p-6">
              <h2 className="text-base font-bold text-[#183C32] mb-4">
                Immutable Security &amp; Operations Audit Trail
              </h2>
              <div className="divide-y divide-[#ECE7DA]">
                {data.auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold text-[#183C32]">
                        {log.action}
                      </span>
                      <span className="text-[#5A605D] ml-2">
                        by {log.actorEmail || 'system'} ({log.actorRole})
                      </span>
                    </div>
                    <span className="font-mono text-[#5A605D] tabular-nums">
                      {new Date(log.createdAt).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
