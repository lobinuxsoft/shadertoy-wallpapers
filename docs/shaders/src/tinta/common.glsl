// Ruido y campo de velocidad, compartidos por las dos pasadas.

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float noise(vec2 p)
{
    vec2 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

float potential(vec2 p, float t)
{
    return noise(p * 2.1 + vec2(t * 0.11, -t * 0.07))
         + 0.50 * noise(p * 4.3 + vec2(-t * 0.13, t * 0.09) + 11.0)
         + 0.22 * noise(p * 9.1 + vec2(t * 0.16, t * 0.12) + 37.0);
}

// Rotor del potencial: remolinos que no comprimen la tinta.
vec2 flow(vec2 p, float t)
{
    const float e = 0.012;
    float dx = potential(p + vec2(e, 0), t) - potential(p - vec2(e, 0), t);
    float dy = potential(p + vec2(0, e), t) - potential(p - vec2(0, e), t);
    return vec2(dy, -dx) / (2.0 * e);
}
