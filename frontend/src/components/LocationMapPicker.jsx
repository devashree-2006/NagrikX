import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair, MapPin, Trash2 } from "lucide-react";

const DEFAULT_CENTER = [20.5937, 78.9629]; // India center fallback
const DEFAULT_ZOOM = 5;

const customPinIcon = L.divIcon({
  className: "nagrikx-map-pin",
  html: `<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;background:#5C49E6;border:3px solid #fff;box-shadow:0 4px 12px rgba(43,30,104,.35);transform:rotate(-45deg);"></div>`,
  iconSize: [26, 26],
  iconAnchor: [13, 26],
});

function LocationMapPicker({ latitude, longitude, onChange }) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const onChangeRef = useRef(onChange);

  const [locating, setLocating] = useState(false);
  const [geoStatus, setGeoStatus] = useState("");

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const hasCoords =
      typeof latitude === "number" && typeof longitude === "number";

    const map = L.map(mapContainerRef.current, {
      center: hasCoords ? [latitude, longitude] : DEFAULT_CENTER,
      zoom: hasCoords ? 15 : DEFAULT_ZOOM,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const placeMarker = (lat, lng) => {
      const roundedLat = Number(lat.toFixed(6));
      const roundedLng = Number(lng.toFixed(6));

      if (markerRef.current) {
        markerRef.current.setLatLng([roundedLat, roundedLng]);
      } else {
        const marker = L.marker([roundedLat, roundedLng], {
          draggable: true,
          icon: customPinIcon,
        }).addTo(map);

        marker.on("dragend", () => {
          const pos = marker.getLatLng();
          onChangeRef.current({
            latitude: Number(pos.lat.toFixed(6)),
            longitude: Number(pos.lng.toFixed(6)),
          });
        });

        markerRef.current = marker;
      }

      onChangeRef.current({ latitude: roundedLat, longitude: roundedLng });
    };

    if (hasCoords) {
      placeMarker(latitude, longitude);
    }

    map.on("click", (event) => {
      placeMarker(event.latlng.lat, event.latlng.lng);
      setGeoStatus("Location pin placed on map.");
    });

    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync external coordinate clears or GPS updates to marker
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (typeof latitude === "number" && typeof longitude === "number") {
      if (markerRef.current) {
        markerRef.current.setLatLng([latitude, longitude]);
      } else {
        const marker = L.marker([latitude, longitude], {
          draggable: true,
          icon: customPinIcon,
        }).addTo(map);
        marker.on("dragend", () => {
          const pos = marker.getLatLng();
          onChangeRef.current({
            latitude: Number(pos.lat.toFixed(6)),
            longitude: Number(pos.lng.toFixed(6)),
          });
        });
        markerRef.current = marker;
      }
    } else if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
      setGeoStatus((prev) =>
        prev === "GPS coordinates cleared." ? prev : ""
      );
    }
  }, [latitude, longitude]);

  const handleUseCurrentLocation = () => {
    setGeoStatus("");
    if (!navigator.geolocation) {
      setGeoStatus(
        "Geolocation is not supported by your browser. You can click the map manually or skip coordinates."
      );
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        onChange({ latitude: lat, longitude: lng });
        if (mapInstanceRef.current) {
          mapInstanceRef.current.setView([lat, lng], 16);
        }
        setGeoStatus("Current GPS location captured. Drag the pin to fine-tune.");
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoStatus(
            "Location permission was declined. You can click anywhere on the map or leave coordinates blank."
          );
        } else {
          setGeoStatus(
            "Unable to detect GPS coordinates automatically. Click the map to set a pin manually."
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleClear = () => {
    onChange({ latitude: null, longitude: null });
    setGeoStatus("GPS coordinates cleared.");
  };

  return (
    <div className="map-picker-box">
      <div className="map-picker-toolbar">
        <div>
          <strong>
            <MapPin size={15} /> Pin Exact Issue Location (Optional)
          </strong>
          <small>
            Grant browser GPS permission only to auto-center the map, or click/drag the pin manually.
          </small>
        </div>
        <div className="map-picker-actions">
          <button
            type="button"
            className="dash-filter-btn"
            onClick={handleUseCurrentLocation}
            disabled={locating}
          >
            <Crosshair size={14} />
            {locating ? "Locating..." : "Use My Location"}
          </button>
          {typeof latitude === "number" && typeof longitude === "number" && (
            <button
              type="button"
              className="dash-secondary-btn map-clear-btn"
              onClick={handleClear}
            >
              <Trash2 size={13} /> Clear Pin
            </button>
          )}
        </div>
      </div>

      <div ref={mapContainerRef} className="leaflet-picker-canvas" />

      <div className="map-picker-footer">
        <span>
          {typeof latitude === "number" && typeof longitude === "number"
            ? `Selected coordinates: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`
            : "No GPS pin selected (optional)"}
        </span>
        {geoStatus && <small>{geoStatus}</small>}
      </div>
    </div>
  );
}

export default LocationMapPicker;
