import { useState, useEffect, useCallback } from "react";
import { Gift, CheckCircle2, XCircle, AlertCircle, RefreshCw } from "lucide-react";
import API from "../../api/axios";
import { formatDateTime } from "../../utils/complaintFormat";

function AdminVouchersSection() {
  const [vouchers, setVouchers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [noteById, setNoteById] = useState({});
  const [banner, setBanner] = useState({ type: "", text: "" });

  const loadVouchers = useCallback(async () => {
    try {
      setLoading(true);
      const res = await API.get("/admin/vouchers");
      setVouchers(res.data?.vouchers || []);
    } catch (err) {
      setBanner({
        type: "error",
        text: err.response?.data?.message || "Unable to load reward voucher requests.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadVouchers();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadVouchers]);

  const handleReview = async (voucherId, decision) => {
    setBanner({ type: "", text: "" });
    try {
      setBusyId(voucherId);
      const res = await API.patch(`/admin/vouchers/${voucherId}/review`, {
        decision,
        adminNote: noteById[voucherId] || "",
      });
      setBanner({
        type: "success",
        text: res.data?.message || `Voucher ${decision}d successfully.`,
      });
      await loadVouchers();
    } catch (err) {
      setBanner({
        type: "error",
        text: err.response?.data?.message || "Unable to process voucher review.",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="admin-page-card">
      <div className="admin-section-heading">
        <div>
          <h3>Citizen Reward Voucher Requests (Evaluation)</h3>
          <p>
            Approve or decline 20-point reward voucher requests submitted by active citizens. Approved vouchers issue a demo voucher status.
          </p>
        </div>
        <button type="button" className="admin-secondary-btn admin-btn-sm" onClick={loadVouchers}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {banner.text && (
        <div
          className={`admin-message ${
            banner.type === "success" ? "admin-success" : "admin-error"
          }`}
          style={{ marginBottom: 14 }}
        >
          {banner.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          {banner.text}
        </div>
      )}

      {loading ? (
        <p style={{ fontSize: 13, color: "#6F6A8A" }}>Loading voucher requests...</p>
      ) : vouchers.length === 0 ? (
        <div className="admin-empty-state" style={{ minHeight: 160 }}>
          <Gift size={28} />
          <h3>No reward voucher requests yet</h3>
          <p>Citizens who earn 20 points from resolved complaints can submit a demo voucher request here.</p>
        </div>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Voucher Code</th>
                <th>Citizen</th>
                <th>Points</th>
                <th>Status</th>
                <th>Admin Note & Action</th>
              </tr>
            </thead>
            <tbody>
              {vouchers.map((v) => {
                const isPending = v.status === "pending_admin_approval";
                return (
                  <tr key={v._id}>
                    <td>
                      <strong>{v.voucherCode}</strong>
                      <div style={{ fontSize: 11, color: "#89839b" }}>
                        {formatDateTime(v.createdAt)}
                      </div>
                    </td>
                    <td>
                      <strong>{v.citizen?.name || "Citizen"}</strong>
                      <div style={{ fontSize: 11.5, color: "#6F6A8A" }}>
                        {v.citizen?.email}
                      </div>
                    </td>
                    <td>{v.pointsUsed} pts</td>
                    <td>
                      <span
                        className={`admin-badge ${
                          v.status === "approved_demo_issued"
                            ? "ab-resolved"
                            : v.status === "rejected"
                            ? "ab-rejected"
                            : "ab-review"
                        }`}
                      >
                        {v.status === "approved_demo_issued"
                          ? "Demo Voucher Issued"
                          : v.status === "rejected"
                          ? "Declined (Refunded)"
                          : "Pending Review"}
                      </span>
                    </td>
                    <td>
                      {isPending ? (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                          <input
                            className="admin-filter-input"
                            style={{ minWidth: 160, padding: "6px 9px", fontSize: 12 }}
                            placeholder="Optional admin note..."
                            value={noteById[v._id] || ""}
                            onChange={(e) =>
                              setNoteById((prev) => ({ ...prev, [v._id]: e.target.value }))
                            }
                          />
                          <button
                            type="button"
                            className="admin-primary-btn admin-btn-sm"
                            disabled={busyId === v._id}
                            onClick={() => handleReview(v._id, "approve")}
                          >
                            <CheckCircle2 size={13} /> Approve Demo
                          </button>
                          <button
                            type="button"
                            className="admin-danger-btn"
                            disabled={busyId === v._id}
                            onClick={() => handleReview(v._id, "reject")}
                          >
                            <XCircle size={13} /> Decline
                          </button>
                        </div>
                      ) : (
                        <div style={{ fontSize: 12, color: "#4D4B68" }}>
                          {v.adminNote || "Reviewed"}
                          {v.reviewedBy?.name ? ` · by ${v.reviewedBy.name}` : ""}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default AdminVouchersSection;
