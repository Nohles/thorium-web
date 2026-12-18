"use client";

import { useEffect, useRef, useState } from "react";
import { Link } from "@readium/shared";
import {   
  Manifest, 
  Publication, 
  Fetcher, 
  HttpFetcher, 
  Layout, 
  ReadingProgression,
  Feature,
  Profile
} from "@readium/shared";
import { useAppDispatch } from "@/lib/hooks";
import {
  resetPublication,
  setRTL,
  setFXL,
  setScriptMode,
  setPositionsList,
  setHasDisplayTransformability,
} from "@/lib/publicationReducer";
import { getScriptMode } from "@readium/navigator";
import { setReaderProfile, ReaderProfile } from "@/lib/readerReducer";
import { serializePositions, type SerializedLocator } from "@/helpers/serializePositions";
import { ErrorHandler, ProcessedError } from "@/helpers/errorHandler";

export interface UsePublicationOptions {
  url: string;
  onError?: (error: ProcessedError) => void;
  fetcher?: Fetcher;
}

export interface UsePublicationReturn {
  // Loading states
  isLoading: boolean;
  error: ProcessedError | null;

  // Publication data
  publication: Publication | null;
  manifest: object | null;
  selfLink: string | null;
  localDataKey: string | null;

  // Profile detection
  profile: ReaderProfile | null;

  // Publication metadata
  isRTL: boolean;
  isFXL: boolean;
  hasDisplayTransformability: boolean;
}

const detectProfile = (manifest: Manifest): ReaderProfile => {
  // Check conformsTo in manifest metadata to determine profile
  const metadata = manifest.metadata;
  if (!metadata) return "webPub"; // Default to webPub when no metadata
  
  const conformsTo = metadata.conformsTo;
  if (!conformsTo) {
    // Robust fallback for mis-labeled manifests: treat image-only readingOrder as comics.
    const items = manifest.readingOrder?.items ?? [];
    if (
      items.length > 0 &&
      items.every((item) => typeof item.type === "string" && item.type.startsWith("image/"))
    ) {
      return "comic";
    }
    return "webPub"; // Default to webPub when no conformsTo
  }
  
  // Handle both string and array formats
  const profiles = Array.isArray(conformsTo) ? conformsTo : [conformsTo];
  
  // Check for audiobook profile first
  if (profiles.some((profile: Profile) => 
    profile === Profile.AUDIOBOOK
  )) {
    return "audio";
  }
  
  // Check for comics profile (DIVINA)
  if (profiles.some((profile: Profile) =>
    profile === Profile.DIVINA
  )) {
    return "comic";
  }
  
  // Check for epub profile
  if (profiles.some((profile: Profile) => 
    profile === Profile.EPUB
  )) {
    return "epub";
  }
  
  // Default to webPub for any other profile or no specific profile
  return "webPub";
};

const isLocalhostUrl = (url: string): boolean => {
  try {
    const { hostname } = new URL(url);
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  } catch {
    return false;
  }
};

const assertLocalAudioLinksArePlayable = (manifest: Manifest, manifestUrl: string) => {
  if (!isLocalhostUrl(manifestUrl)) return;

  const audioLinks = manifest.readingOrder?.items.filter((link) => link.type?.startsWith("audio/")) ?? [];
  const hasGeneratedLocalAssetPaths = audioLinks.some((link) => link.href.startsWith("/"));
  const generatorVersion = manifest.metadata.otherMetadata?.["https://github.com/nohles/go-toolkit#version"];

  if (hasGeneratedLocalAssetPaths && generatorVersion) {
    throw new Error(
      "This local audiobook manifest uses generated root-relative audio hrefs that the browser cannot play from the publication server. " +
      "Regenerate the manifest with playable audio asset hrefs before opening it in Thorium Web."
    );
  }
};

const loading: UsePublicationReturn = {
  isLoading: true, error: null, publication: null, manifest: null,
  selfLink: null, localDataKey: null, profile: null,
  isRTL: false, isFXL: false, hasDisplayTransformability: false,
};

export const usePublication = ({ url, onError, fetcher }: UsePublicationOptions): UsePublicationReturn => {
  const dispatch = useAppDispatch();
  const [result, setResult] = useState<{ url: string; value: UsePublicationReturn }>();
  const options = useRef({ onError, fetcher });
  useEffect(() => {
    options.current = { onError, fetcher };
  }, [onError, fetcher]);

  useEffect(() => {
    let cancelled = false;
    setResult(undefined);
    dispatch(resetPublication());
    dispatch(setReaderProfile(undefined));

    const load = async () => {
      try {
        if (!url) throw new Error("Manifest URL is required");
        const decodedUrl = decodeURIComponent(url);
        const link = new Link({ href: decodedUrl });
        const provided = options.current.fetcher;
        const self = await (provided ?? new HttpFetcher(undefined)).get(link).link();
        if (cancelled) return;
        const selfLink = self.toURL(decodedUrl);
        if (!selfLink) throw new Error("Manifest URL could not be resolved");

        const manifestFetcher = provided ?? new HttpFetcher(undefined, selfLink);
        const data = await manifestFetcher.get(link).readAsJSON();
        if (cancelled) return;
        const manifest = Manifest.deserialize(data);
        if (!manifest) throw new Error("Invalid manifest");
        manifest.setSelfLink(selfLink);
        const profile = detectProfile(manifest);
        if (profile === "audio") assertLocalAudioLinksArePlayable(manifest, selfLink);
        const publication = new Publication({ manifest, fetcher: manifestFetcher });
        let positions: SerializedLocator[] = [];
        if (profile === "epub") {
          try {
            positions = serializePositions(await publication.positionsFromManifest()) ?? [];
          } catch (error) {
            if (!cancelled) console.error("Failed to fetch positions:", error);
          }
          if (cancelled) return;
        }

        // Readers consume the profile, layout and positions on their first render.
        const { metadata } = publication;
        const isRTL = metadata.effectiveReadingProgression === ReadingProgression.rtl;
        const isFXL = profile === "comic" || (profile === "epub" && metadata.effectiveLayout === Layout.fixed);
        const hasDisplayTransformability = metadata.accessibility?.feature?.some(
          feature => feature?.value === Feature.DISPLAY_TRANSFORMABILITY.value
        ) ?? false;
        dispatch(setReaderProfile(profile));
        dispatch(setScriptMode(getScriptMode(metadata)));
        dispatch(setRTL(isRTL));
        dispatch(setFXL(isFXL));
        dispatch(setHasDisplayTransformability(hasDisplayTransformability));
        dispatch(setPositionsList(positions));
        setResult({ url, value: {
          isLoading: false, error: null, publication, manifest: data as object,
          selfLink, localDataKey: selfLink + "-current-location", profile,
          isRTL, isFXL, hasDisplayTransformability,
        } });
      } catch (cause) {
        if (cancelled) return;
        const error = ErrorHandler.process(cause, url ? "Error loading manifest" : "Validation");
        setResult({ url, value: { ...loading, isLoading: false, error } });
        options.current.onError?.(error);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [url, dispatch]);

  // A URL change must hide the previous reader even before effects run.
  return result?.url === url ? result.value : loading;
};
