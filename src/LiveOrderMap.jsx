import { Fragment, useEffect } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from "react-leaflet";

const formatNumber = (value) => Math.round(value || 0).toLocaleString("en-IN");
const formatMoney = (value) => `${value < 0 ? "−" : ""}₹${Math.abs(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

function FitMapToMarkers({ markers }) {
  const map = useMap();

  useEffect(() => {
    const locations = markers
      .filter((marker) => Number.isFinite(marker.latitude) && Number.isFinite(marker.longitude))
      .map((marker) => [marker.latitude, marker.longitude]);
    if (locations.length > 1) map.fitBounds(locations, { padding: [28, 28], maxZoom: 11 });
    else if (locations.length === 1) map.setView(locations[0], 11);
  }, [markers, map]);

  return null;
}

function MarkerPopup({ marker }) {
  return (
    <Popup>
      <div className="map-popup">
        <strong>{marker.city} · {marker.zone}</strong>
        <span>Confirmed orders <b>{formatNumber(marker.confirmedOrders)}</b></span>
        <span>Delivered orders <b>{formatNumber(marker.deliveredOrders)}</b></span>
        <span>On-time <b>{(marker.onTimeRate * 100).toFixed(1)}%</b></span>
        <span>Avg. delivery <b>{marker.averageDeliveryMinutes.toFixed(1)} min</b></span>
        <span>Contribution / order <b>{formatMoney(marker.contributionPerOrder)}</b></span>
        <small>{formatNumber(marker.lateOrders)} late · {formatNumber(marker.cancelledOrders)} cancelled · {formatNumber(marker.refundedOrders)} refunded</small>
      </div>
    </Popup>
  );
}

export default function LiveOrderMap({ markers, mode, onModeChange }) {
  const maxOrders = Math.max(1, ...markers.map((marker) => marker.deliveredOrders));
  const plottable = markers.filter((marker) => Number.isFinite(marker.latitude) && Number.isFinite(marker.longitude));

  return (
    <section className="card live-map-card">
      <div className="card-header">
        <div>
          <h2>Live Order Map</h2>
          <p>Confirmed, delivered, and exception orders by store zone · OpenStreetMap</p>
        </div>
        <div className="segmented map-mode-switch" role="group" aria-label="Map display">
          <button className={mode === "markers" ? "selected" : ""} onClick={() => onModeChange("markers")}>Confirmed vs. delivered</button>
          <button className={mode === "density" ? "selected" : ""} onClick={() => onModeChange("density")}>Order density view</button>
        </div>
      </div>
      <div className="live-map">
        <MapContainer center={[22.4, 79.4]} zoom={4} scrollWheelZoom={false}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitMapToMarkers markers={plottable} />
          {plottable.map((marker) => {
            const position = [marker.latitude, marker.longitude];
            if (mode === "density") {
              const radius = 7 + 18 * Math.sqrt(marker.deliveredOrders / maxOrders);
              return (
                <CircleMarker
                  key={marker.id}
                  center={position}
                  radius={radius}
                  pathOptions={{
                    color: marker.contributionPerOrder >= 0 ? "#159b78" : "#df7367",
                    fillColor: marker.contributionPerOrder >= 0 ? "#159b78" : "#e4a344",
                    fillOpacity: 0.4,
                    weight: 2,
                  }}
                >
                  <MarkerPopup marker={marker} />
                </CircleMarker>
              );
            }

            return (
              <Fragment key={marker.id}>
                {marker.confirmedOrders > 0 && (
                  <CircleMarker center={position} radius={13} pathOptions={{ color: "#6678e8", fillColor: "#6678e8", fillOpacity: 0.22, weight: 2 }}>
                    <MarkerPopup marker={marker} />
                  </CircleMarker>
                )}
                {marker.deliveredOrders > 0 && (
                  <CircleMarker center={position} radius={8} pathOptions={{ color: "#159b78", fillColor: "#159b78", fillOpacity: 0.8, weight: 2 }}>
                    <MarkerPopup marker={marker} />
                  </CircleMarker>
                )}
                {(marker.lateOrders + marker.cancelledOrders + marker.refundedOrders) > 0 && (
                  <CircleMarker center={position} radius={17} pathOptions={{ color: "#df7367", fillColor: "#df7367", fillOpacity: 0.06, weight: 2 }}>
                    <MarkerPopup marker={marker} />
                  </CircleMarker>
                )}
              </Fragment>
            );
          })}
        </MapContainer>
      </div>
      <div className="map-legend">
        {mode === "markers" ? (
          <>
            <span><i className="map-legend-dot confirmed" /> Confirmed</span>
            <span><i className="map-legend-dot delivered" /> Delivered</span>
            <span><i className="map-legend-dot exceptions" /> Late / cancelled / refunded</span>
          </>
        ) : (
          <>
            <span>Circle size reflects delivered orders</span>
            <span><i className="map-legend-dot margin-positive" /> Positive contribution</span>
            <span><i className="map-legend-dot margin-negative" /> Negative contribution</span>
          </>
        )}
        {!plottable.length && <span className="map-empty">No mapped orders match these filters.</span>}
      </div>
    </section>
  );
}
