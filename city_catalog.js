import { activeEntries, watchPublicSiteConfig } from "./site_config.js";

const cityIdPattern = /^[a-z0-9][a-z0-9-]{0,39}$/;

export function watchCityCatalog(onCities, onError) {
  return watchPublicSiteConfig(config => {
    const cities = activeEntries(config.cities)
      .filter(city => cityIdPattern.test(city.id))
      .map(city => ({ id: city.id, name: city.name.trim() }))
      .sort((first, second) => first.name.localeCompare(second.name));
    onCities(cities);
  }, onError);
}
