import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  AlertCircle,
  CheckCircle2,
  Crosshair,
  Loader2,
  MapPin,
  Trash2,
} from "lucide-react";
import API from "../api/axios";

const DEFAULT_CENTER = [20.5937, 78.9629]; // India center fallback
const DEFAULT_ZOOM = 5;

const customPinIcon = L.divIcon({
  className: "nagrikx-map-pin",
  html: `<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;background:#5C49E6;border:3px solid #fff;box-shadow:0 4px 12px rgba(43,30,104,.35);transform:rotate(-45deg);"></div>`,
  iconSize: [26, 26],
  iconAnchor: [13, 26],
});

function LocationMapPicker({
  latitude,
  longitude,
  onChange,
  onAddressResolved,
  onSwitchToManual,
  autoDetectOnMount = true,
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const onAddressResolvedRef = useRef(onAddressResolved);
  const hasAutoRequestedRef = useRef(false);
  const geocodeSeqRef = useRef(0);
  const gpsReqSeqRef = useRef(0);
  const clearedByButtonRef = useRef(false);

  const [locating, setLocating] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [locStatus, setLocStatus] = useState(
    typeof latitude === "number" && typeof longitude === "number"
      ? "detected"
      : "idle"
  ); // "idle" | "detecting" | "detected" | "unavailable"
  const [locSource, setLocSource] = useState(""); // "" | "gps" | "pin"
  const [geoStatus, setGeoStatus] = useState("");

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onAddressResolvedRef.current = onAddressResolved;
  }, [onAddressResolved]);

  const reverseGeocode = async (lat, lng, source, forceApply = false) => {
    const seq = ++geocodeSeqRef.current;
    setGeocoding(true);
    try {
      const res = await API.get("/complaints/geocode/reverse", {
        params: { lat, lng },
      });
      if (seq !== geocodeSeqRef.current) return;

      const { available, address, locality } = res.data || {};
      if (available && address) {
        onAddressResolvedRef.current?.({
          address,
          locality: locality || "",
          source,
          forceApply,
        });
        setGeoStatus(
          source === "gps"
            ? `Address resolved from your current GPS: ${address}`
            : `Address resolved for pinned spot: ${address}`
        );
      } else {
        setGeoStatus(
          source === "gps"
            ? "GPS coordinates captured, but readable street name could not be fetched. Please enter or refine the address above."
            : "Map pin placed. Please confirm or type the exact street address above."
        );
      }
    } catch {
      if (seq !== geocodeSeqRef.current) return;
      setGeoStatus(
        "Coordinates captured. Reverse address lookup is unavailable right now — enter or edit the address above manually."
      );
    } finally {
      if (seq === geocodeSeqRef.current) {
        setGeocoding(false);
      }
    }
  };

  const requestBrowserLocation = ({ forceApplyAddress = false } = {}) => {
    const reqId = ++gpsReqSeqRef.current;

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocStatus("unavailable");
      setLocSource("");
      setGeoStatus(
        "Browser geolocation is not supported on this device. Please type the complaint address manually or click on the map."
      );
      return;
    }

    setLocating(true);
    setLocStatus("detecting");
    setGeoStatus("Checking browser GPS and looking up readable address...");

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (reqId !== gpsReqSeqRef.current) return;
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        setLocating(false);
        setLocStatus("detected");
        setLocSource("gps");
        onChangeRef.current?.({ latitude: lat, longitude: lng });
        if (mapInstanceRef.current) {
          mapInstanceRef.current.setView([lat, lng], 16);
        }
        reverseGeocode(lat, lng, "gps", forceApplyAddress);
      },
      (err) => {
        if (reqId !== gpsReqSeqRef.current) return;
        setLocating(false);
        setLocStatus("unavailable");
        setLocSource("");
        if (err.code === err.PERMISSION_DENIED) {
          setGeoStatus(
            "Location permission was denied. Enter the issue address manually above or click anywhere on the map."
          );
        } else {
          setGeoStatus(
            "Unable to detect your GPS location automatically. Enter the address manually above or click the map."
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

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

    const handlePinPicked = (lat, lng) => {
      gpsReqSeqRef.current += 1;
      setLocating(false);
      const roundedLat = Number(lat.toFixed(6));
      const roundedLng = Number(lng.toFixed(6));
      setLocStatus("detected");
      setLocSource("pin");
      onChangeRef.current?.({ latitude: roundedLat, longitude: roundedLng });
      reverseGeocode(roundedLat, roundedLng, "pin", false);
    };

    const placeMarker = (lat, lng, triggerGeocode = false) => {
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
          handlePinPicked(pos.lat, pos.lng);
        });

        markerRef.current = marker;
      }

      if (triggerGeocode) {
        handlePinPicked(roundedLat, roundedLng);
      } else {
        onChangeRef.current?.({ latitude: roundedLat, longitude: roundedLng });
      }
    };

    if (hasCoords) {
      placeMarker(latitude, longitude, false);
    }

    map.on("click", (event) => {
      placeMarker(event.latlng.lat, event.latlng.lng, true);
    });

    mapInstanceRef.current = map;

    if (autoDetectOnMount && !hasCoords && !hasAutoRequestedRef.current) {
      hasAutoRequestedRef.current = true;
      requestBrowserLocation({ forceApplyAddress: false });
    }

    return () => {
      gpsReqSeqRef.current += 1;
      geocodeSeqRef.current += 1;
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
          const roundedLat = Number(pos.lat.toFixed(6));
          const roundedLng = Number(pos.lng.toFixed(6));
          setLocStatus("detected");
          setLocSource("pin");
          onChangeRef.current?.({
            latitude: roundedLat,
            longitude: roundedLng,
          });
          reverseGeocode(roundedLat, roundedLng, "pin", false);
        });
        markerRef.current = marker;
      }
    } else if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
      setLocSource("");
      setLocStatus((prev) => (prev === "unavailable" ? prev : "idle"));
      if (!clearedByButtonRef.current) {
        setGeoStatus("");
      }
      clearedByButtonRef.current = false;
    }
  }, [latitude, longitude]);

  const handleUseCurrentLocation = () => {
    clearedByButtonRef.current = false;
    requestBrowserLocation({ forceApplyAddress: true });
  };

  const handleClear = () => {
    gpsReqSeqRef.current += 1;
    geocodeSeqRef.current += 1;
    clearedByButtonRef.current = true;
    setLocating(false);
    setGeocoding(false);
    setLocSource("");
    setLocStatus("idle");
    onChangeRef.current?.({ latitude: null, longitude: null });
    setGeoStatus(
      "GPS pin cleared. You can enter a different issue address manually or click another location on the map."
    );
    onSwitchToManual?.();
  };

  const hasSelectedCoords =
    typeof latitude === "number" && typeof longitude === "number";

  const statusLabel =
    locStatus === "detecting" || geocoding
      ? "Detecting location"
      : locStatus === "detected" || hasSelectedCoords
        ? "Location detected"
        : locStatus === "unavailable"
          ? "Location unavailable"
          : "Manual location mode";

  const statusTone =
    locStatus === "detecting" || geocoding
      ? "detecting"
      : locStatus === "detected" || hasSelectedCoords
        ? "detected"
        : locStatus === "unavailable"
          ? "unavailable"
          : "idle";

  return (
    <div className="map-picker-box">
      <div className="map-picker-toolbar">
        <div>
          <strong>
            <MapPin size={15} /> Issue Location Map &amp; GPS Assist
          </strong>
          <small>
            Reporting an issue elsewhere? Edit the address above, click the exact spot on the map, or clear GPS.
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
            {locating ? "Detecting..." : "Use my current location"}
          </button>
          {hasSelectedCoords && (
            <button
              type="button"
              className="dash-secondary-btn map-clear-btn"
              onClick={handleClear}
            >
              <Trash2 size={13} /> Clear GPS / Other Place
            </button>
          )}
        </div>
      </div>

      <div className="loc-status-row" role="status" aria-live="polite">
        <span className={`loc-status-pill ${statusTone}`}>
          {statusTone === "detecting" && <Loader2 size={13} className="spin" />}
          {statusTone === "detected" && <CheckCircle2 size={13} />}
          {statusTone === "unavailable" && <AlertCircle size={13} />}
          {statusTone === "idle" && <MapPin size={13} />}
          {statusLabel}
        </span>
        {geoStatus && <span className="loc-status-detail">{geoStatus}</span>}
      </div>

      {locSource === "gps" && hasSelectedCoords && (
        <div className="loc-gps-disclaimer">
          <span>
            Live GPS coordinates were captured from your device. If the civic problem is at a different street or ward, do not submit your home/current GPS by mistake.
          </span>
          <button
            type="button"
            className="dash-secondary-btn map-clear-btn"
            onClick={handleClear}
          >
            Report a different location instead
          </button>
        </div>
      )}

      <div ref={mapContainerRef} className="leaflet-picker-canvas" />

      <div className="map-picker-footer">
        <span>
          {hasSelectedCoords
            ? `Selected coordinates (${locSource === "gps" ? "Device GPS" : "Map pin"}): ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`
            : "No GPS coordinates attached — manual address will be submitted"}
        </span>
      </div>
    </div>
  );
}

export default LocationMapPicker;
