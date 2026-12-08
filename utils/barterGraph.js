function hasWantedCriteria(item) {
  const hasItems = Array.isArray(item.wantedItems) && item.wantedItems.length > 0;
  const hasCats = Array.isArray(item.wantedCategories) && item.wantedCategories.length > 0;
  return hasItems || hasCats;
}


function canExchange(source, target) {
  if (source.id === target.id) return false;
  
  if (source.sellerId && target.sellerId && String(source.sellerId) === String(target.sellerId)) {
    return false;
  }

  const wantedItems = (source.wantedItems || []).map((w) => w.trim().toLowerCase()).filter(Boolean);
  const wantedCats = source.wantedCategories || [];

  if (wantedItems.length === 0 && wantedCats.length === 0) return false;

  const targetHaystack = [
    target.title || '',
    target.category || '',
    ...(Array.isArray(target.tags) ? target.tags : []),
  ]
    .join(' ')
    .toLowerCase();

  
  const isMatch =
    wantedItems.length > 0
      ? wantedItems.some((kw) => targetHaystack.includes(kw))
      : wantedCats.includes(target.category);

  if (!isMatch) return false;

    const p1 = Number(source.price) || 0;
  const p2 = Number(target.price) || 0;
  if (p1 > 0 && p2 > 0) {
    const maxPrice = Math.max(p1, p2);
    if (Math.abs(p1 - p2) / maxPrice > 0.35) return false;
  }

  return true;
}


function findBarterChains(startListing, allListings, maxDepth = 4) {
  const candidates = allListings.filter(
    (item) =>
      item.status === 'available' &&
      (item.dealType === 'exchange' || item.dealType === 'both') &&
      hasWantedCriteria(item)
  );

  if (!candidates.some((c) => c.id === startListing.id)) {
    return [];
  }

  const adjacency = new Map();
  for (const item of candidates) {
    adjacency.set(
      item.id,
      candidates.filter((other) => canExchange(item, other))
    );
  }

  const chains = [];
  const visitedListings = new Set([startListing.id]);
  const visitedSellers = new Set(startListing.sellerId ? [String(startListing.sellerId)] : []);

  function dfs(current, path) {
    const neighbors = adjacency.get(current.id) || [];

    for (const next of neighbors) {
      if (next.id === startListing.id && path.length >= 2) {
        chains.push([...path, startListing]);
        continue;
      }

      if (path.length >= maxDepth) continue;
      if (visitedListings.has(next.id)) continue;

      const sellerKey = next.sellerId ? String(next.sellerId) : null;
      if (sellerKey && visitedSellers.has(sellerKey)) continue;

      visitedListings.add(next.id);
      if (sellerKey) visitedSellers.add(sellerKey);

      dfs(next, [...path, next]);

      visitedListings.delete(next.id);
      if (sellerKey) visitedSellers.delete(sellerKey);
    }
  }

  dfs(startListing, [startListing]);

  chains.sort((a, b) => a.length - b.length);
  return chains.slice(0, 10);
}

module.exports = { findBarterChains, canExchange };