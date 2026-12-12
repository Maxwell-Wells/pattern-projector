import { CAD_EXTENSIONS, isCadFileName } from "@/_lib/cad";

export const acceptedMimeTypes = [
  "image/svg+xml",
  "application/pdf",
  "application/xml", // Drive classifies Inkscape SVGs as XML text on iPad
];

export const acceptedExtensions = [
  ".PDF",
  ".SVG",
  ...CAD_EXTENSIONS.map((e) => e.toUpperCase()),
];

/** Value for the file input's `accept`: CAD files rarely have a MIME type, so list extensions too. */
export const acceptAttribute = [...acceptedMimeTypes, ...CAD_EXTENSIONS].join(
  ",",
);

// Check if selected file is a PDF, SVG or CAD (DXF, HPGL) file
export default function isValidFile(file: File): boolean {
  if (isCadFileName(file.name)) {
    return true;
  }

  for (const type of acceptedMimeTypes) {
    if (file.type === type) {
      return true;
    }
  }

  if (file.type === "" && file.name) {
    const fileName = file.name;
    const lastDotIndex = fileName.lastIndexOf(".");
    if (lastDotIndex === -1) {
      return false;
    }
    const extension = fileName.substring(lastDotIndex).toUpperCase();
    return acceptedExtensions.includes(extension);
  }
  return false;
}
