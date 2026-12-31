/**
 * afrorama line icons for the career explorer (drawn for the site, no emoji).
 * 24 × 24 grid, 1.6 stroke, round ends; colour comes from the text colour.
 */
(function () {
  const P = {
    // sectors / quiz results
    programme: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9.5 4h5v2.5h-5z"/><path d="M9 12.5l2 2 4-4"/><path d="M9 17.5h6"/>',
    field:     '<path d="M3 20L12 5l9 15z"/><path d="M12 5v15"/><path d="M8.8 20l3.2-5.5 3.2 5.5"/>',
    evidence:  '<path d="M3.5 20h17"/><path d="M6.5 16.5v-4M10.5 16.5v-7M14.5 16.5v-5"/><circle cx="17.5" cy="6.5" r="2.6"/><path d="M19.4 8.4L21 10"/>',
    money:     '<ellipse cx="12" cy="6" rx="7" ry="2.5"/><path d="M5 6v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6"/><path d="M5 10v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-4"/><path d="M5 14v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-4"/>',
    builder:   '<path d="M12 3c3 2 4.5 5.5 4.5 9.5L14.2 16H9.8l-2.3-3.5C7.5 8.5 9 5 12 3z"/><circle cx="12" cy="9.5" r="1.7"/><path d="M10 16l-1.2 4.5L12 18.5l3.2 2L14 16"/>',
    story:     '<path d="M4 10v4h3l8.5 4.5v-13L7 10z"/><path d="M18.5 9.5a3.5 3.5 0 0 1 0 5"/><path d="M7 14l1.6 5.5h2.6L9.6 14"/>',
    health:    '<path d="M12 20s-7.5-4.6-7.5-10.3A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20z"/><path d="M7.5 12.5h2.6l1.3-2.3 1.9 4.6 1.3-2.3h2.4"/>',
    earth:     '<path d="M5 19.5c0-8.5 5-13.5 14.5-14.5 0 9.5-5 14.5-14 14.5z"/><path d="M5 19.5l8.5-8.5"/>',
    rights:    '<path d="M12 4v16"/><path d="M8 20h8"/><path d="M4.5 7.5h15"/><path d="M5 7.5l-2.5 6h5z"/><path d="M2.5 13.5a2.5 2.5 0 0 0 5 0"/><path d="M19 7.5l-2.5 6h5z"/><path d="M16.5 13.5a2.5 2.5 0 0 0 5 0"/>',
    education: '<path d="M3 6.5c3-1.6 6-1.6 9 0v13c-3-1.6-6-1.6-9 0z"/><path d="M21 6.5c-3-1.6-6-1.6-9 0v13c3-1.6 6-1.6 9 0z"/>',
    // employer types
    globe:     '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.4 2.4 3.4 5.4 3.4 8.5s-1 6.1-3.4 8.5c-2.4-2.4-3.4-5.4-3.4-8.5s1-6.1 3.4-8.5z"/>',
    house:     '<path d="M3.5 11L12 4.5l8.5 6.5"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
    columns:   '<path d="M3 9l9-5 9 5z"/><path d="M5.5 9v9M9.8 9v9M14.2 9v9M18.5 9v9"/><path d="M3 20h18"/>',
    bank:      '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M8 16.5l3-3 2 2 3.5-3.5"/><path d="M9 9V5.5h6V9"/>',
    shop:      '<path d="M4 9l1.6-5h12.8L20 9"/><path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 11.5V20h13v-8.5"/><path d="M10 20v-4.5h4V20"/>',
    giving:    '<circle cx="14.5" cy="6.5" r="3"/><path d="M2.5 14.5h3.5l3.4-1.4c1-.4 2.1.3 2.1 1.3 0 .8-.6 1.4-1.4 1.4H8"/><path d="M11.5 15.8h4l4.2-3c.9-.6 2 .4 1.4 1.3L18.5 19H6.5L2.5 17.8"/>',
    briefcase: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5v-2A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5v2"/><path d="M3.5 12.5h17"/>',
    // quiz answers
    cap:       '<path d="M2 9.5l10-5 10 5-10 5z"/><path d="M6 11.5V16c0 1.6 2.7 3 6 3s6-1.4 6-3v-4.5"/><path d="M22 9.5v5.5"/>',
    seedling:  '<path d="M12 20v-8"/><path d="M12 12c0-4-3-6-7-6 0 4 3 6 7 6z"/><path d="M12 14.5c0-3.5 2.5-5.5 6.5-5.5 0 3.5-2.5 5.5-6.5 5.5z"/><path d="M8 20h8"/>',
    switch:    '<path d="M4 8h14l-3.5-3.5"/><path d="M20 16H6l3.5 3.5"/>',
    heart:     '<path d="M12 20s-7.5-4.6-7.5-10.3A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20z"/>',
    thumb:     '<path d="M7 11v9H3.5v-9z"/><path d="M7 11l4-7c1.6 0 2.6 1.1 2.3 2.7L12.7 10H18a2 2 0 0 1 2 2.3l-1.1 6A2 2 0 0 1 17 20H7"/>',
    neutral:   '<circle cx="12" cy="12" r="8.5"/><path d="M9 9.5v.6M15 9.5v.6"/><path d="M8.5 15h7"/>',
    no:        '<circle cx="12" cy="12" r="8.5"/><path d="M9 9l6 6M15 9l-6 6"/>',
    pin:       '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    pitch:     '<rect x="3.5" y="4" width="17" height="11" rx="1.5"/><path d="M12 15v3.5M8.5 21l3.5-2.5 3.5 2.5"/><path d="M7.5 11.5l3-3 2 2 4-4"/>',
    camera:    '<rect x="3" y="7" width="13" height="10" rx="2"/><path d="M16 10.5l5-3v9l-5-3"/>',
    document:  '<path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.5v4h4"/><path d="M9.5 12h6M9.5 15.5h6"/>',
    people:    '<circle cx="9" cy="8" r="3"/><path d="M3.5 19.5c.5-3.6 2.7-5.6 5.5-5.6s5 2 5.5 5.6"/><circle cx="17" cy="9" r="2.3"/><path d="M15.6 13.8c2.6-.4 4.5 1.3 5 4.4"/>',
    flask:     '<path d="M9.5 3.5h5"/><path d="M10.5 3.5v6l-5.3 8.8a1.5 1.5 0 0 0 1.3 2.2h11a1.5 1.5 0 0 0 1.3-2.2l-5.3-8.8v-6"/><path d="M7.8 15.5h8.4"/>',
  };
  window.CE_ICON = function (key) {
    const d = P[key];
    return d ? `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>` : '';
  };
  window.CE_ICON_PATHS = P;
})();
