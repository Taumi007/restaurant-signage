"""Constants for Restaurant Signage."""

DOMAIN = "restaurant_signage"
VERSION = "1.30.0b46"

STORAGE_KEY = f"{DOMAIN}.data"
STORAGE_VERSION = 1

MEDIA_DIR = "restaurant_signage"  # below /config
URL_STATIC = "/restaurant_signage_static"
# frontend is served below a versioned path, so every update gets new URLs for ALL modules
# (panel.js imports ui.js, render.js … relatively; a query string on panel.js alone does not reach them)
URL_STATIC_V = f"{URL_STATIC}/{VERSION}"
URL_MEDIA = "/restaurant_signage_media"
URL_ORIGINAL = "/restaurant_signage_original"
URL_API = "/api/restaurant_signage"
URL_PLAYER = "/signage"
PANEL_URL = "restaurant-signage"
PRINT_PANEL_URL = "restaurant-signage-print"
MOBILE_PANEL_URL = "restaurant-signage-mobile"

COLLECTIONS = (
    "displays",
    "groups",
    "items",
    "categories",
    "layouts",
    "presentations",
    "events",
    "media",
    "fonts",
    "print_docs",
)
TRASH_DAYS = 30  # deleted objects stay restorable this long

# changes to these collections do not bump the data version (players and the print editor ignore them)
QUIET_COLLECTIONS = ("print_docs",)

AUTO = "auto"
BLANK = "blank"
CAMERA_PREFIX = "camera:"

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tif", ".tiff"}
# Vektorgrafiken (Logos): werden geprüft und unverändert als Vektor gespeichert, ohne WebP/Vorschaubild
VECTOR_EXT = {".svg"}
FONT_EXT = {".ttf", ".otf", ".woff", ".woff2"}
# Videos werden unverändert gespeichert (MP4 mit H.264 läuft auf allen Fernsehern)
VIDEO_EXT = {".mp4", ".m4v", ".webm", ".mov"}
