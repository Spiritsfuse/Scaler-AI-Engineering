import React, { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";
import { useAction, usePersistentState } from "./hooks.js";
import ErrorBanner from "./components/ErrorBanner.jsx";
import Profiles from "./pages/Profiles.jsx";
import Practice from "./pages/Practice.jsx";
import History from "./pages/History.jsx";

const PAGES = ["Profiles", "Practice", "History"];
const pageFromHash = () => (PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : "Profiles");

export default function App() {
  const [page, setPage] = useState(pageFromHash);
  const [profiles, setProfiles] = useState([]);
  const [profileId, setProfileId] = usePersistentState("interviewPrep.profileId", "");
  const { error, run, clearError } = useAction();

  const loadProfiles = useCallback(async () => {
    const list = await run(() => api("/profiles"));
    if (list) setProfiles(list);
  }, [run]);

  useEffect(() => {
    loadProfiles();
    const onHash = () => setPage(pageFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [loadProfiles]);

  const handleCreated = async (profile) => {
    setProfileId(profile._id);
    await loadProfiles();
  };

  return (
    <div className="layout">
      <aside>
        <div className="brand">Interview <span>Prep</span></div>
        <nav>
          {PAGES.map((p) => (
            <a key={p} href={`#${p}`} className={page === p ? "active" : ""}>
              {p}
            </a>
          ))}
        </nav>
      </aside>
      <main>
        <ErrorBanner message={error} onDismiss={clearError} />
        {page === "Profiles" && (
          <Profiles profiles={profiles} selectedId={profileId} onSelect={setProfileId} onCreated={handleCreated} />
        )}
        {page === "Practice" && <Practice profiles={profiles} profileId={profileId} onSelect={setProfileId} />}
        {page === "History" && <History profiles={profiles} profileId={profileId} onSelect={setProfileId} />}
      </main>
    </div>
  );
}
