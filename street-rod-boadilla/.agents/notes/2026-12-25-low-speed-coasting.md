# Add low-speed coasting friction

Added a small coasting resistance that fades out above 8 m/s (29 km/h). Lifting off the throttle now slows the car more promptly at low speeds while leaving acceleration and braking inputs unchanged.

Validation: `npm run check` and `npm run game:build` passed.
