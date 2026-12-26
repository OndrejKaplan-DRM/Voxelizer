// Pustí se ve stránce při zavírání okna: uloží rozehraný svět, stejně jako tlačítko „Uložit a ukončit“.
// Hra načítá uložený svět na pozadí a nehlásí, kdy je hotová. Uložit ho dřív by znamenalo přepsat stavby prázdným světem.
// Proto napřed prázdná zapisovací transakce: IndexedDB ji pustí, až doběhne čtení, které hra začala před ní.
(async () => {
  const { world } = window.__vox.app;
  if (!world || !world.spawned || world.game) return;
  await new Promise((hotovo) => {
    const otevreni = indexedDB.open('voxelizer');
    otevreni.onerror = hotovo;
    otevreni.onsuccess = () => {
      const transakce = otevreni.result.transaction('worlds', 'readwrite');
      transakce.objectStore('worlds').count();
      transakce.oncomplete = hotovo;
      transakce.onabort = hotovo;
    };
  });
  await world.save();
})();
