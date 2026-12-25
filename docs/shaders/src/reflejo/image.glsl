// Reflejo: cualquier imagen, con el agua subiendo a sus pies (iChannel0 = tu imagen).

float hash(vec2 p) { return fract(sin(dot(p, vec2(269.5, 183.3))) * 43758.5453); }

float noise(vec2 p)
{
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

// La imagen cubre la pantalla sin deformarse, con un paneo lento.
vec3 picture(vec2 uv)
{
    vec2 size = max(iChannelResolution[0].xy, vec2(1.0));
    float screen = iResolution.x / iResolution.y, image = size.x / size.y;
    vec2 fit = screen > image ? vec2(1.0, image / screen) : vec2(screen / image, 1.0);
    uv = (uv - 0.5) * fit * 0.96 + 0.5 + vec2(0.015 * sin(iTime * 0.10), 0.0);
    return texture(iChannel0, uv).rgb;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    vec2 uv = fragCoord / iResolution.xy;
    float level = 0.30 + 0.006 * sin(iTime * 0.6);
    vec3 col;
    if (uv.y > level) {
        col = picture(uv);
    } else {
        float near = (level - uv.y) / level;
        float x = uv.x * iResolution.x / iResolution.y;
        float w = noise(vec2(x * 6.0, 34.0 / (0.16 + near) - iTime * 1.3)) + 0.5 * noise(vec2(x * 13.0 + 5.0, 70.0 / (0.16 + near) + iTime * 1.7)) - 0.75;
        vec2 q = vec2(uv.x + w * near * 0.035, 2.0 * level - uv.y + w * near * 0.075);
        col = picture(q) * mix(vec3(0.86, 0.93, 1.0), vec3(0.30, 0.42, 0.58), near);
        col += vec3(0.75, 0.88, 1.0) * 0.16 * smoothstep(0.35, 0.72, w) * (1.0 - near);
        col += vec3(0.8, 0.9, 1.0) * 0.18 * smoothstep(0.02, 0.0, near);
    }
    fragColor = vec4(col, 1.0);
}
