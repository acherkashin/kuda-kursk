import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from "react-router";
import { isListMapSlug, listCategories } from "../domain/catalogList";
import { App } from "./App";

function MainMapRedirect() {
  const location = useLocation();

  return (
    <Navigate
      to={{ pathname: "/maps/main", search: location.search, hash: location.hash }}
      replace
    />
  );
}

function MapRoute() {
  const { slug, view, listCategory } = useParams();
  if (view && (view !== "list" || !isListMapSlug(slug) ||
      (listCategory && !listCategories(slug).some(({ slug }) => slug === listCategory)))) {
    return <MainMapRedirect />;
  }
  return <App />;
}

export function AppRouter() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route path="/" element={<MainMapRedirect />} />
        <Route path="/maps/:slug/:view?/:listCategory?" element={<MapRoute />} />
        <Route path="*" element={<MainMapRedirect />} />
      </Routes>
    </BrowserRouter>
  );
}
