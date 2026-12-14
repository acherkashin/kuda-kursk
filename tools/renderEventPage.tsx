import { renderToStaticMarkup } from "react-dom/server";
import { EventPage } from "../src/components/event-page/EventPage";
import { eventPagePath } from "../src/domain/eventPage";
import { eventStartDateTime, getMoscowDate } from "../src/domain/events";
import { mainMap } from "../src/domain/mapCatalog";
import type { EventFeature } from "./eventContent";

export function createEventPage(feature: EventFeature, siteOrigin: string) {
  const { balloonContent, categories, event, links } = feature.properties;
  const { name, description, address, image } = balloonContent;
  const url = new URL(eventPagePath(feature.id), siteOrigin).href;
  const imageUrl = new URL(image || mainMap.logo, siteOrigin).href;
  const endDate = event.dates.reduce((latest, { date, endDate }) => {
    const lastDate = endDate ?? date;
    return lastDate > latest ? lastDate : latest;
  }, "");
  const [longitude, latitude] = feature.geometry.coordinates;
  const schema = {
    "@context": "https://schema.org",
    "@graph": event.dates.map((date, index) => ({
      "@type": "Event",
      "@id": `${url}#event${event.dates.length > 1 ? `-${index + 1}` : ""}`,
      url,
      name,
      description,
      startDate: eventStartDateTime(date),
      endDate: date.endDate,
      image: image ? imageUrl : undefined,
      location: {
        "@type": "Place",
        name: event.venue,
        address: { "@type": "PostalAddress", streetAddress: address, addressCountry: "RU" },
        geo: { "@type": "GeoCoordinates", latitude, longitude }
      }
    }))
  };

  return {
    metadata: {
      title: `${name} — ${mainMap.title}`,
      description: description.replace(/\s+/g, " ").trim(),
      canonicalUrl: url,
      imageUrl,
      largeImage: Boolean(image)
    },
    structuredData: JSON.stringify(schema).replaceAll("<", "\\u003c"),
    markup: renderToStaticMarkup(
      <EventPage
        id={feature.id}
        name={name}
        description={description}
        address={address}
        image={image}
        category={categories?.[0]}
        details={event}
        coordinates={feature.geometry.coordinates}
        announcement={links[0].url}
        endDate={endDate}
        ended={endDate < getMoscowDate()}
      />
    )
  };
}
