import React from "react";

export default function ProfileSelect({ profiles, value, onChange }) {
  return (
    <label>
      Profile
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Profile">
        <option value="">Select a profile...</option>
        {profiles.map((p) => (
          <option key={p._id} value={p._id}>
            {p.role} ({p.experienceLevel}): {p.topics.join(", ")}
          </option>
        ))}
      </select>
    </label>
  );
}
