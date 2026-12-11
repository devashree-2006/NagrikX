import { BarChart3 } from "lucide-react";

export function TrendLineChart({ title, subtitle, data = [], series = [] }) {
  const width = 640;
  const height = 210;
  const padLeft = 38;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 34;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(
    1,
    ...data.flatMap((row) => series.map((s) => Number(row[s.key]) || 0))
  );

  const getX = (index) => {
    if (data.length <= 1) return padLeft + plotW / 2;
    return padLeft + (index / (data.length - 1)) * plotW;
  };

  const getY = (val) => padTop + plotH - ((Number(val) || 0) / maxVal) * plotH;

  const yTicks = [0, Math.round(maxVal / 2), maxVal];

  return (
    <section className="analytics-card">
      <div className="analytics-header">
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>

      {data.length === 0 ? (
        <div className="notif-empty" style={{ padding: "28px 12px" }}>
          <BarChart3 size={28} />
          <h4>No trend data for selected range</h4>
          <p>Adjust date filters or wait for complaint activity.</p>
        </div>
      ) : (
        <>
          <div className="analytics-legend">
            {series.map((s) => (
              <span className="analytics-legend-item" key={s.key}>
                <span
                  className="analytics-legend-dot"
                  style={{ background: s.color }}
                />
                {s.label}
              </span>
            ))}
          </div>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            style={{ width: "100%", height: "auto", display: "block" }}
            role="img"
            aria-label={title}
          >
            {yTicks.map((tick, idx) => {
              const y = getY(tick);
              return (
                <g key={idx}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke="#ECE8F8"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padLeft - 6}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="10"
                    fill="#8A84A2"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {series.map((s) => {
              const pts = data
                .map((row, idx) => `${getX(idx)},${getY(row[s.key])}`)
                .join(" ");
              return (
                <g key={s.key}>
                  <polyline
                    fill="none"
                    stroke={s.color}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={pts}
                  />
                  {data.map((row, idx) => (
                    <circle
                      key={`${s.key}-${row.period}`}
                      cx={getX(idx)}
                      cy={getY(row[s.key])}
                      r="4"
                      fill="#FFFFFF"
                      stroke={s.color}
                      strokeWidth="2"
                    >
                      <title>{`${row.period} · ${s.label}: ${row[s.key] || 0}`}</title>
                    </circle>
                  ))}
                </g>
              );
            })}

            {data.map((row, idx) => {
              const step = Math.max(1, Math.ceil(data.length / 7));
              if (idx % step !== 0 && idx !== data.length - 1) return null;
              return (
                <text
                  key={`x-${row.period}`}
                  x={getX(idx)}
                  y={height - 10}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#7B7492"
                >
                  {row.period}
                </text>
              );
            })}
          </svg>
        </>
      )}
    </section>
  );
}

export function HorizontalBarChart({ title, subtitle, rows = [], emptyText }) {
  const maxVal = Math.max(1, ...rows.map((r) => Number(r.value) || 0));

  return (
    <section className="analytics-card">
      <div className="analytics-header">
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="notif-empty" style={{ padding: "24px 12px" }}>
          <p>{emptyText || "No records in this period."}</p>
        </div>
      ) : (
        rows.map((row) => (
          <div className="admin-bar-row" key={row.label}>
            <div className="admin-bar-label">
              <span>{row.label}</span>
              <span>{row.sublabel || row.value}</span>
            </div>
            <div className="admin-bar-track">
              <div
                className="admin-bar-fill"
                style={{ width: `${Math.round(((Number(row.value) || 0) / maxVal) * 100)}%` }}
              />
            </div>
          </div>
        ))
      )}
    </section>
  );
}
