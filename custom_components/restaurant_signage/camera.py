"""Preview camera: shows contact sheets / images requested via the restaurant_signage/preview command."""

from __future__ import annotations

from homeassistant.components.camera import Camera
from homeassistant.core import callback

from .entity import hub_device


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    async_add_entities([SignagePreviewCamera(entry.runtime_data)])


class SignagePreviewCamera(Camera):
    """Static image camera fed by the integration."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    _attr_icon = "mdi:image-search"

    def __init__(self, sig) -> None:
        super().__init__()
        self.sig = sig
        self._attr_name = "Vorschau"
        self._attr_unique_id = "restaurant_signage_hub_preview"
        self._attr_device_info = hub_device()
        self.content_type = "image/jpeg"

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.sig.preview_entity_id = self.entity_id
        self.async_on_remove(self.sig.add_listener(self._changed))

    @callback
    def _changed(self) -> None:
        self.async_write_ha_state()

    async def async_camera_image(self, width: int | None = None, height: int | None = None) -> bytes | None:
        return self.sig.preview_image
