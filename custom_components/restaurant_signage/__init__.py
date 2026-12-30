"""Restaurant Signage – digital menu boards for Home Assistant."""

from __future__ import annotations

import logging
import os

import voluptuous as vol

from homeassistant.components import panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse
from homeassistant.exceptions import ServiceValidationError
import homeassistant.helpers.config_validation as cv

from . import live, websocket
from .api import async_import_file, export_json, register_views, write_export
from .const import DOMAIN, MOBILE_PANEL_URL, PANEL_URL, PRINT_PANEL_URL, URL_MEDIA, URL_ORIGINAL, URL_STATIC_V
from .core import Signage

_LOGGER = logging.getLogger(__name__)

PLATFORMS = [Platform.BINARY_SENSOR, Platform.BUTTON, Platform.CALENDAR, Platform.CAMERA, Platform.SELECT,
             Platform.SENSOR, Platform.SWITCH]

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

type SignageConfigEntry = ConfigEntry[Signage]


async def async_setup_entry(hass: HomeAssistant, entry: SignageConfigEntry) -> bool:
    """Set up Restaurant Signage from a config entry."""
    sig = Signage(hass)
    await sig.async_setup()
    hass.data[DOMAIN] = sig
    entry.runtime_data = sig

    if not hass.data.get(f"{DOMAIN}_http"):
        # views and static paths cannot be unregistered -> only once per HA run
        register_views(hass)
        hass.http.register_view(live.LiveStaticView())
        await live.async_setup(hass)
        websocket.async_register(hass)
        await hass.http.async_register_static_paths([
            StaticPathConfig(URL_STATIC_V, os.path.join(os.path.dirname(__file__), "frontend"), True),
            StaticPathConfig(URL_MEDIA, sig.media_dir, True),
            StaticPathConfig(URL_ORIGINAL, sig.original_dir, True),
        ])
        hass.data[f"{DOMAIN}_http"] = True

    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL,
        webcomponent_name="restaurant-signage-panel",
        module_url=f"{live.URL_STATIC_LIVE}/panel.js",
        sidebar_title="Signage",
        sidebar_icon="mdi:television-play",
        require_admin=True,
        config={},
    )
    # print editor: own sidebar entry "Druckkarten" (also opened in a separate tab from the Signage panel).
    # Runs in an iframe -> own document (styles, window.print() only print the menu pages).
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PRINT_PANEL_URL,
        webcomponent_name="restaurant-signage-print",
        module_url=f"{live.URL_STATIC_LIVE}/print-editor.js",
        sidebar_title="Druckkarten",
        sidebar_icon="mdi:printer",
        embed_iframe=True,
        require_admin=True,
        config={},
    )

    # smartphone page: own sidebar entry (also in the companion app), no layout/print editor
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=MOBILE_PANEL_URL,
        webcomponent_name="restaurant-signage-mobile",
        module_url=f"{live.URL_STATIC_LIVE}/mobile.js",
        sidebar_title="Signage Handy",
        sidebar_icon="mdi:cellphone-cog",
        require_admin=True,
        config={},
    )

    _register_services(hass)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    from .entity import link_devices

    link_devices(hass, entry)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: SignageConfigEntry) -> bool:
    """Unload a config entry."""
    ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if ok:
        from homeassistant.components import frontend

        frontend.async_remove_panel(hass, PANEL_URL)
        frontend.async_remove_panel(hass, PRINT_PANEL_URL)
        frontend.async_remove_panel(hass, MOBILE_PANEL_URL)
        await entry.runtime_data.async_unload()
        for service in hass.services.async_services_for_domain(DOMAIN):
            hass.services.async_remove(DOMAIN, service)
    return ok


def _sig(hass: HomeAssistant) -> Signage:
    sig = hass.data.get(DOMAIN)
    if sig is None:
        raise ServiceValidationError("Restaurant Signage ist nicht eingerichtet")
    return sig


def _find(sig: Signage, coll: str, ref: str) -> dict:
    """Find object by id or (case-insensitive) name."""
    obj = sig.store.get(coll, ref)
    if obj is None:
        obj = next((o for o in sig.data[coll] if str(o.get("name", "")).lower() == str(ref).lower()), None)
    if obj is None:
        raise ServiceValidationError(f"'{ref}' nicht gefunden ({coll})")
    return obj


def _register_services(hass: HomeAssistant) -> None:
    async def reload_players(call: ServiceCall) -> None:
        sig = _sig(hass)
        sig.reload_players(
            _find(sig, "groups", call.data["group"])["id"] if call.data.get("group") else None,
            _find(sig, "displays", call.data["display"])["id"] if call.data.get("display") else None,
            bool(call.data.get("hard")),
        )

    async def player_command(call: ServiceCall) -> None:
        sig = _sig(hass)
        group = _find(sig, "groups", call.data["group"])["id"] if call.data.get("group") else None
        display = _find(sig, "displays", call.data["display"])["id"] if call.data.get("display") else None
        if call.data["command"] == "identify":
            sig.identify(display, group)
        else:
            sig.player_command(call.data["command"], display, group)

    async def show_message(call: ServiceCall) -> None:
        sig = _sig(hass)
        groups = [_find(sig, "groups", g)["id"] for g in call.data.get("groups") or []]
        sig.show_message(call.data.get("message", ""), call.data.get("duration"), groups)

    async def set_item(call: ServiceCall) -> None:
        sig = _sig(hass)
        item = _find(sig, "items", call.data["item"])
        patch = {key: call.data[key] for key in ("active", "price", "price2", "name", "description", "badge") if key in call.data}
        sig.store.upsert("items", {"id": item["id"], **patch})  # price changes are recorded in the price history

    async def set_presentation(call: ServiceCall) -> None:
        sig = _sig(hass)
        value = call.data.get("presentation") or "auto"
        if value not in ("auto", "blank") and not value.startswith("camera:"):
            value = _find(sig, "presentations", value)["id"]
        coll = "displays" if call.data.get("display") else "groups"
        target = _find(sig, coll, call.data.get("display") or call.data.get("group"))
        target["select_override"] = value
        sig.store.save()

    async def set_power(call: ServiceCall) -> None:
        sig = _sig(hass)
        on = bool(call.data["power"])
        if call.data.get("group"):
            await sig.async_set_group_power(_find(sig, "groups", call.data["group"])["id"], on)
        else:
            await sig.async_set_all_power(on)

    async def cast_pc(call: ServiceCall) -> None:
        from .remotelink import ask_url, private_ipv4

        sig = _sig(hass)
        display = _find(sig, "displays", call.data["display"])
        host = call.data["host"].strip()
        if not private_ipv4(host):
            raise ServiceValidationError("host muss eine private IPv4-Adresse sein (z. B. 192.168.1.20)")
        url = ask_url(host, call.data["port"], display.get("name") or display["id"])
        if not await sig.remotelink.async_cast(display["id"], url, call.data.get("title") or host):
            raise ServiceValidationError(f"Fernseher „{display.get('name')}“ ist nicht verbunden")

    async def stop_cast(call: ServiceCall) -> None:
        sig = _sig(hass)
        sig.remotelink.stop(_find(sig, "displays", call.data["display"])["id"])

    async def apply_schedule(call: ServiceCall) -> None:
        await _sig(hass).async_apply_schedule()

    async def import_backup(call: ServiceCall) -> None:
        from . import tools

        sig = _sig(hass)
        try:
            path = await hass.async_add_executor_job(tools.resolve_path, hass.config.config_dir, call.data["path"])
            if not await hass.async_add_executor_job(os.path.isfile, path):
                raise ValueError(f"Datei nicht gefunden: {call.data['path']}")
            await async_import_file(hass, sig, path)
        except (ValueError, OSError, KeyError) as err:
            raise ServiceValidationError(f"Import fehlgeschlagen: {err}") from err
        _LOGGER.info("Signage-Export importiert aus %s", path)

    async def export_backup(call: ServiceCall) -> ServiceResponse:
        from homeassistant.util import dt as dt_util

        from . import tools

        sig = _sig(hass)
        target = call.data.get("path") or f"/share/signage-export-{dt_util.now().strftime('%Y%m%d-%H%M')}.zip"
        if not target.lower().endswith(".zip"):
            target += ".zip"
        try:
            path = await hass.async_add_executor_job(tools.resolve_path, hass.config.config_dir, target)
            result = await hass.async_add_executor_job(
                write_export, sig, export_json(sig), path, call.data["media"], call.data["originals"]
            )
        except (ValueError, OSError) as err:
            raise ServiceValidationError(f"Export fehlgeschlagen: {err}") from err
        _LOGGER.info("Signage-Export geschrieben: %s (%.1f MB, %s Dateien)", path, result["bytes"] / 1e6, result["files"])
        return result

    hass.services.async_register(DOMAIN, "export_backup", export_backup, vol.Schema({
        vol.Optional("path"): cv.string,
        vol.Optional("media", default=True): cv.boolean,
        vol.Optional("originals", default=True): cv.boolean,
    }), supports_response=SupportsResponse.OPTIONAL)
    hass.services.async_register(DOMAIN, "reload_players", reload_players, vol.Schema({
        vol.Optional("group"): cv.string,
        vol.Optional("display"): cv.string,
        vol.Optional("hard", default=False): cv.boolean,
    }))
    hass.services.async_register(DOMAIN, "player_command", player_command, vol.Schema({
        vol.Required("command"): vol.In(["next", "prev", "pause", "resume", "identify"]),
        vol.Optional("group"): cv.string,
        vol.Optional("display"): cv.string,
    }))
    hass.services.async_register(DOMAIN, "show_message", show_message, vol.Schema({
        vol.Optional("message", default=""): cv.string,
        vol.Optional("duration"): vol.Coerce(float),
        vol.Optional("groups"): vol.All(cv.ensure_list, [cv.string]),
    }))
    hass.services.async_register(DOMAIN, "set_item", set_item, vol.Schema({
        vol.Required("item"): cv.string,
        vol.Optional("active"): cv.boolean,
        vol.Optional("price"): vol.Coerce(float),
        vol.Optional("price2"): vol.Coerce(float),
        vol.Optional("name"): cv.string,
        vol.Optional("description"): cv.string,
        vol.Optional("badge"): cv.string,
    }))
    hass.services.async_register(DOMAIN, "set_presentation", set_presentation, vol.Schema({
        vol.Optional("group"): cv.string,
        vol.Optional("display"): cv.string,
        vol.Optional("presentation", default="auto"): cv.string,
    }))
    hass.services.async_register(DOMAIN, "set_power", set_power, vol.Schema({
        vol.Optional("group"): cv.string,
        vol.Required("power"): cv.boolean,
    }))
    hass.services.async_register(DOMAIN, "cast_pc", cast_pc, vol.Schema({
        vol.Required("display"): cv.string,
        vol.Required("host"): cv.string,
        vol.Optional("port", default=5980): vol.All(vol.Coerce(int), vol.Range(min=1, max=65535)),
        vol.Optional("title"): cv.string,
    }))
    hass.services.async_register(DOMAIN, "stop_cast", stop_cast, vol.Schema({vol.Required("display"): cv.string}))
    hass.services.async_register(DOMAIN, "apply_schedule", apply_schedule)
    hass.services.async_register(DOMAIN, "import_backup", import_backup, vol.Schema({
        vol.Required("path"): cv.string,
    }))
