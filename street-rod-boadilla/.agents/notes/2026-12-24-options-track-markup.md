# Keep track selection outside hidden options

Closed the options section with its matching `</section>` tag. The malformed close tag had left the track selector inside the initially hidden options panel, so choosing a mode hid the mode buttons without revealing the track.

Validation: `npm run check` and `npm run game:build` passed.
