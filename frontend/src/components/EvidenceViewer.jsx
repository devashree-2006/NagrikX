import { useState, useEffect, useCallback } from "react";
import { Eye, Download, FileText, X, ExternalLink } from "lucide-react";
import API from "../api/axios";
import { useEscapeKey } from "../hooks/useEscapeKey";

function normalizeApiPath(url) {
  if (!url) return "";
  if (url.startsWith("/api/")) {
    return url.slice(4); // axios baseURL already ends with /api
  }
  return url;
}

export function EvidenceGallery({ items = [], label = "Evidence" }) {
  const [preview, setPreview] = useState(null);
  const [loadingIdx, setLoadingIdx] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    return () => {
      if (preview?.objectUrl) {
        URL.revokeObjectURL(preview.objectUrl);
      }
    };
  }, [preview]);

  const closePreview = useCallback(() => {
    setPreview((prev) => {
      if (prev?.objectUrl) {
        URL.revokeObjectURL(prev.objectUrl);
      }
      return null;
    });
  }, []);

  useEscapeKey(Boolean(preview), closePreview);

  if (!items || items.length === 0) return null;

  const openItem = async (item, idx) => {
    setError("");
    if (!item?.url) return;

    // External URL fallback
    if (item.url.startsWith("http://") || item.url.startsWith("https://")) {
      window.open(item.url, "_blank", "noopener,noreferrer");
      return;
    }

    try {
      setLoadingIdx(idx);
      const res = await API.get(normalizeApiPath(item.url), {
        responseType: "blob",
      });
      const mimeType =
        item.mimeType || res.headers["content-type"] || "application/octet-stream";
      const blob = new Blob([res.data], { type: mimeType });
      const objectUrl = URL.createObjectURL(blob);

      if (preview?.objectUrl) {
        URL.revokeObjectURL(preview.objectUrl);
      }

      setPreview({
        objectUrl,
        mimeType,
        name: item.originalName || `${label} #${idx + 1}`,
      });
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to load protected evidence file."
      );
    } finally {
      setLoadingIdx(null);
    }
  };

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {items.map((item, idx) => (
          <button
            key={item._id || item.filename || idx}
            type="button"
            onClick={() => openItem(item, idx)}
            disabled={loadingIdx === idx}
            className="evidence-chip-btn"
          >
            {item.mimeType === "application/pdf" ? (
              <FileText size={14} />
            ) : (
              <Eye size={14} />
            )}
            <span>
              {loadingIdx === idx
                ? "Loading..."
                : item.originalName || `${label} #${idx + 1}`}
            </span>
          </button>
        ))}
      </div>

      {error && (
        <p style={{ color: "#c43b3b", fontSize: 12, marginTop: 6 }}>{error}</p>
      )}

      {preview && (
        <div
          className="evidence-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={closePreview}
        >
          <div
            className="evidence-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="evidence-modal-head">
              <strong>{preview.name}</strong>
              <div style={{ display: "flex", gap: 8 }}>
                <a
                  href={preview.objectUrl}
                  download={preview.name}
                  className="evidence-chip-btn"
                >
                  <Download size={14} /> Download
                </a>
                <a
                  href={preview.objectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="evidence-chip-btn"
                >
                  <ExternalLink size={14} /> Open Tab
                </a>
                <button
                  type="button"
                  onClick={closePreview}
                  className="evidence-chip-btn"
                  aria-label="Close preview"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            <div className="evidence-modal-body">
              {preview.mimeType.startsWith("image/") ? (
                <img
                  src={preview.objectUrl}
                  alt={preview.name}
                  style={{ maxWidth: "100%", maxHeight: "70vh", borderRadius: 10 }}
                />
              ) : preview.mimeType === "application/pdf" ? (
                <iframe
                  src={preview.objectUrl}
                  title={preview.name}
                  style={{ width: "100%", height: "70vh", border: "none", borderRadius: 10 }}
                />
              ) : (
                <p>Preview unavailable. Use Download above to open the file.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
