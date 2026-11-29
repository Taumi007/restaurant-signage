"""Shared entity helpers."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import DOMAIN
from .core import Signage


def hub_device() -> DeviceInfo:
    """Device for global entities."""
    return DeviceInfo(identifiers={(DOMAIN, "hub")}, name="Restaurant Signage",
                      manufacturer="Restaurant Signage", model="Steuerung")


class SignageEntity(Entity):
    """Base entity bound to a stored object (or the hub)."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, sig: Signage, coll: str | None, obj_id: str | None, key: str) -> None:
        self.sig = sig
        self.coll = coll
        self.obj_id = obj_id
        self._attr_unique_id = f"{DOMAIN}_{coll or 'hub'}_{obj_id or ''}_{key}"
        if coll is None:
            self._attr_device_info = hub_device()
        else:
            obj = self.obj or {}
            model = "Fernseher" if coll == "displays" else "TV-Gruppe"
            self._attr_device_info = DeviceInfo(
                identifiers={(DOMAIN, f"{coll}_{obj_id}")},
                name=f"{'Signage' if coll == 'displays' else 'Signage-Gruppe'} {obj.get('name', obj_id)}",
                manufacturer="Restaurant Signage", model=model, via_device=(DOMAIN, "hub"),
            )

    @property
    def obj(self) -> dict[str, Any] | None:
        return self.sig.store.get(self.coll, self.obj_id) if self.coll else None

    @property
    def available(self) -> bool:
        return self.coll is None or self.obj is not None

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(self.sig.add_listener(self._changed))

    @callback
    def _changed(self) -> None:
        if self.hass and self.available:
            self.async_write_ha_state()


def setup_dynamic(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
    factory: Callable[[Signage], dict[str, Callable[[], Entity]]],
) -> None:
    """Add/remove entities whenever groups/displays change."""
    sig: Signage = entry.runtime_data
    known: dict[str, Entity] = {}

    @callback
    def _sync() -> None:
        wanted = factory(sig)
        new = []
        for key, make in wanted.items():
            if key not in known:
                ent = make()
                known[key] = ent
                new.append(ent)
        registry = er.async_get(hass)
        for key in list(known):
            if key not in wanted:
                ent = known.pop(key)
                if ent.entity_id and registry.async_get(ent.entity_id):
                    registry.async_remove(ent.entity_id)
                elif ent.hass:
                    hass.async_create_task(ent.async_remove())
        if new:
            async_add_entities(new)

    _sync()
    entry.async_on_unload(sig.add_listener(_sync))
