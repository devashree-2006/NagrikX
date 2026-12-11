import { useEffect, useRef, useMemo } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapPin } from "lucide-react";

const STATUS_COLOR = {
  Submitted: "#5C49E6",
  "Under Review": "#5C49E6",
  "Under Verification": "#5C49E6",
  Verified: "#356CE6",
  Assigned: "#248CE7",
  "In Progress": "#248CE7",
  "Resolution Submitted": "#D99B00",
  "Verified Resolved": "#1D8A5B",
  Resolved: "#1D8A5B",
  Escalated: "#C83E3E",
  Reopened: "#C05212",
  Rejected: "#7B7492",
};

function createSafePopupElement(point) {
  const wrap = document.createElement("div");
  wrap.style.fontFamily = "DM Sans, sans-serif";
  wrap.style.fontSize = "12px";
  wrap.style.lineHeight = "1.45";
  wrap.style.minWidth = "180px";

  const addLine = (label, value, bold = false) => {
    const row = document.createElement("div");
    if (bold) {
      const strong = document.createElement("strong");
      strong.textContent = value;
      row.appendChild(strong);
    } else {
      const strong = document.createElement("strong");
      strong.textContent = `${label}: `;
      const span = document.createElement("span");
      span.textContent = value;
      row.appendChild(strong);
      row.appendChild(span);
    }
    wrap.appendChild(row);
  };

  addLine("", `${point.complaintId} · ${point.status}`, true);
  addLine("Issue", point.title);
  addLine("Category", point.category);
  addLine("Department", point.assignedDepartment);
  addLine("Area", point.area);
  addLine(
    "Submitted",
    point.createdAt ? new Date(point.createdAt).toLocaleDateString() : "—"
  );
  return wrap;
}

function clusterByGrid(points, zoom) {
  // Cluster only when points are numerous and map is zoomed out
  if (points.length <= 20 || zoom >= 14) {
    return points.map((p) => ({ type: "single", point: p }));
  }

  const cellSize = zoom <= 6 ? 1.5 : zoom <= 9 ? 0.35 : zoom <= 11 ? 0.08 : 0.02;
  const buckets = new Map();

  for (const pt of points) {
    const gx = Math.floor(pt.latitude / cellSize);
    const gy = Math.floor(pt.longitude / cellSize);
    const key = `${gx}:${gy}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(pt);
  }

  const result = [];
  for (const group of buckets.values()) {
    if (group.length === 1) {
      result.push({ type: "single", point: group[0] });
    } else {
      const avgLat =
        group.reduce((s, p) => s + p.latitude, 0) / group.length;
      const avgLng =
        group.reduce((s, p) => s + p.longitude, 0) / group.length;
      result.push({
        type: "cluster",
        latitude: avgLat,
        longitude: avgLng,
        count: group.length,
        points: group,
      });
    }
  }
  return result;
}

function ComplaintDistributionMap({ mapData, loading }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);

  const counts = mapData?.counts || {
    totalMatching: 0,
    withCoordinates: 0,
    withoutCoordinates: 0,
  };
  const points = useMemo(() => mapData?.points || [], [mapData]);
  const areaClusters = mapData?.areaClusters || [];

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [20.5937, 78.9629],
      zoom: 5,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerGroupRef.current;
    if (!map || !layer) return;

    const renderMarkers = () => {
      layer.clearLayers();
      const zoom = map.getZoom();
      const items = clusterByGrid(points, zoom);

      items.forEach((item) => {
        if (item.type === "cluster") {
          const icon = L.divIcon({
            className: "nagrikx-cluster-pin",
            html: `<div style="width:34px;height:34px;border-radius:50%;background:#6B4FD1;color:#fff;border:3px solid #fff;box-shadow:0 4px 12px rgba(43,30,104,.32);display:grid;place-items:center;font-size:12px;font-weight:800;">${item.count}</div>`,
            iconSize: [34, 34],
            iconAnchor: [17, 17],
          });
          const m = L.marker([item.latitude, item.longitude], { icon }).addTo(layer);
          m.on("click", () => {
            map.setView([item.latitude, item.longitude], Math.min(16, zoom + 3));
          });
        } else {
          const pt = item.point;
          const color = STATUS_COLOR[pt.status] || "#5C49E6";
          const marker = L.circleMarker([pt.latitude, pt.longitude], {
            radius: 8,
            color: "#FFFFFF",
            weight: 2,
            fillColor: color,
            fillOpacity: 0.92,
          }).addTo(layer);

          marker.bindPopup(createSafePopupElement(pt));
        }
      });
    };

    renderMarkers();
    if (points.length > 0) {
      const bounds = L.latLngBounds(points.map((p) => [p.latitude, p.longitude]));
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    } else {
      map.setView([20.5937, 78.9629], 5);
    }

    map.on("zoomend", renderMarkers);
    return () => {
      map.off("zoomend", renderMarkers);
    };
  }, [points]);

  return (
    <section className="analytics-card">
      <div className="analytics-header">
        <div>
          <h3>
            <MapPin size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
            Complaint Geographic Distribution Map
          </h3>
          <p>
            Displays geolocated complaints only. Citizen personal contact info and internal notes are hidden.
          </p>
        </div>
      </div>

      <div className="analytics-map-meta">
        <span className="analytics-map-pill">
          Total Matching: {counts.totalMatching}
        </span>
        <span className="analytics-map-pill">
          Mapped With GPS: {counts.withCoordinates}
        </span>
        <span className="analytics-map-pill">
          Without GPS Coordinates: {counts.withoutCoordinates}
        </span>
      </div>

      {loading ? (
        <div className="notif-empty"><p>Loading map markers...</p></div>
      ) : (
        <div ref={containerRef} className="analytics-map-canvas" />
      )}

      {points.length === 0 && !loading && (
        <p style={{ marginTop: 10, fontSize: 12, color: "#7B7492" }}>
          No complaints in the selected filter range include GPS coordinates yet.
        </p>
      )}

      {areaClusters.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <strong style={{ display: "block", fontSize: 12.5, marginBottom: 8 }}>
            Complaints by Area / Locality
          </strong>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Area / Locality</th>
                  <th>Total</th>
                  <th>Resolved</th>
                  <th>Escalated</th>
                </tr>
              </thead>
              <tbody>
                {areaClusters.map((row) => (
                  <tr key={row.area}>
                    <td><strong>{row.area}</strong></td>
                    <td>{row.count}</td>
                    <td>{row.resolved}</td>
                    <td>{row.escalated}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

export default ComplaintDistributionMap;
