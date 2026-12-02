/* RENTPLAY PH V5 — shared live catalog, deduplicated counts and submission guard */
"use strict";
window.RENTPLAY_FIREBASE = {
  enabled: true, mode: "live", projectId: "jdigitalrental",
  sharedCatalog: true, readOnly: false,
  collections: {games: "games", waitingList: "publicWaitingList"},
  start() {
    if (this.started) return;
    this.started = true;
    import("https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js")
      .then(async ({initializeApp, getApps}) => {
        const {getFirestore, collection, onSnapshot, doc, writeBatch, serverTimestamp} = await import("https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js");
        const config = {
          apiKey: "AIzaSyDYxovJjUSbgiAPLbsNPpcUbrSCISnejqY",
          authDomain: "jdigitalrental.firebaseapp.com",
          projectId: "jdigitalrental",
          storageBucket: "jdigitalrental.firebasestorage.app",
          messagingSenderId: "611741872259",
          appId: "1:611741872259:web:01b3c2bec73d078999ebb6"
        };
        const app = getApps().find(a => a.name === "[DEFAULT]") || initializeApp(config);
        const db = getFirestore(app);
        const pending = new Map(), recent = new Map();
        this.joinWaitingList = async ({gameId, gameName, customerName, accountType, rentalPeriod, rentalPlan, price}) => {
          if (!gameId || !gameName || !customerName || !["Trophy", "Non-Trophy"].includes(accountType)) throw new Error("Invalid request");
          const key = JSON.stringify([gameId, accountType, customerName.trim().toLowerCase().replace(/\s+/g," ")]);
          if (pending.has(key)) return pending.get(key);
          const previous = recent.get(key);
          if (previous && Date.now()-previous.at < 60000) return previous.id;
          const task = (async () => {
            const reservation = doc(collection(db, "waitingList"));
            const id = reservation.id;
            const data = {gameId, gameName, customerName, accountType, rentalPeriod, rentalPlan, status: "waiting", source: "rentplay-ph", createdAt: serverTimestamp()};
            if (typeof price === "number" && Number.isFinite(price) && price >= 0) data.price = price;
            const batch = writeBatch(db);
            batch.set(reservation, data);
            batch.set(doc(db, "publicWaitingList", id), {gameId, gameName, accountType});
            await batch.commit();
            recent.set(key,{id,at:Date.now()});
            return id;
          })();
          pending.set(key,task);
          try { return await task; } finally { pending.delete(key); }
        };
        const fail = (scope,error) => {
          console.warn("RENTPLAY "+scope+" unavailable:",error);
          window.dispatchEvent(new CustomEvent("rentplay:error",{detail:{scope,code:error?.code||"unknown"}}));
        };
        onSnapshot(collection(db, "games"), snapshot => {
          window.dispatchEvent(new CustomEvent("rentplay:games", {detail: snapshot.docs}));
        }, error => fail("catalog",error));
        onSnapshot(collection(db, "publicWaitingList"), snapshot => {
          const counts = Object.create(null), legacy = Object.create(null);
          snapshot.forEach(item => {
            const d = item.data();
            const type = String(d.accountType || "").toLowerCase().replace(/[\s-]/g, "");
            const slot = type === "nontrophy" ? "nonTrophy" : "trophy";
            const key = d.gameId || d.gameName;
            if (!key) return;
            const target = d.gameId ? counts : legacy;
            if (!target[key]) target[key] = {trophy: 0, nonTrophy: 0};
            target[key][slot]++;
          });
          window.dispatchEvent(new CustomEvent("rentplay:waiting", {detail: {byId:counts,legacy}}));
        }, error => fail("waiting",error));
      }).catch(error => {console.error("RENTPLAY Firebase failed:", error); window.dispatchEvent(new CustomEvent("rentplay:error",{detail:{scope:"catalog",code:error?.code||"unknown"}}));});
  },
  async joinWaitingList() {throw new Error("Firebase is still loading. Please try again.");}
};
