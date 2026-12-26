// The reaction runs on a small grid in the corner of the buffers, always this many cells tall, so
// it looks the same on any screen and costs little on a big one.
const float ROWS = 270.0;

vec2 grid(vec2 resolution) {
    return min(floor(vec2(ROWS * resolution.x / resolution.y, ROWS)), resolution);
}

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

// x is the food and y what eats it. Off the edge it goes on at the other side.
vec2 cell(sampler2D state, ivec2 at, ivec2 size) {
    return texelFetch(state, (at + size) % size, 0).xy;
}

// One step of Gray-Scott. w marks a cell as alive: a new buffer, all zeros, starts over.
vec4 react(sampler2D state, vec2 fragCoord, vec2 resolution, float time) {
    ivec2 size = ivec2(grid(resolution));
    ivec2 at = ivec2(fragCoord);
    if (at.x >= size.x || at.y >= size.y) return vec4(0.0);

    vec2 place = fragCoord / float(size.y);
    if (texelFetch(state, at, 0).w < 0.5) {
        vec2 spot = floor(place * 9.0);
        float seed = step(0.45, hash(spot)) * smoothstep(0.32, 0.2, length(fract(place * 9.0) - 0.3 - 0.4 * hash(spot + 7.0)));
        return vec4(1.0 - 0.5 * seed, 0.35 * seed, 0.0, 1.0);
    }

    vec2 here = cell(state, at, size);
    vec2 around = 0.2 * (cell(state, at + ivec2(1, 0), size) + cell(state, at - ivec2(1, 0), size)
                       + cell(state, at + ivec2(0, 1), size) + cell(state, at - ivec2(0, 1), size))
                + 0.05 * (cell(state, at + ivec2(1, 1), size) + cell(state, at - ivec2(1, 1), size)
                        + cell(state, at + ivec2(1, -1), size) + cell(state, at - ivec2(1, -1), size));
    // Slow tides of feed and kill rates: where they rise it thins out into dots, where they fall it
    // grows back, so it never settles.
    float tide = 0.5 + 0.25 * (sin(place.x * 3.5 + time * 0.13) + sin(place.y * 3.1 - place.x * 2.1 + time * 0.17));
    tide = clamp((tide - 0.35) / 0.5, 0.0, 1.0);
    float feed = mix(0.040, 0.032, tide);
    float kill = mix(0.0590, 0.0685, tide);
    float eaten = here.x * here.y * here.y;
    here += vec2(1.0, 0.5) * (around - here) + vec2(-eaten + feed * (1.0 - here.x), eaten - (feed + kill) * here.y);
    return vec4(clamp(here, 0.0, 1.0), 0.0, 1.0);
}
