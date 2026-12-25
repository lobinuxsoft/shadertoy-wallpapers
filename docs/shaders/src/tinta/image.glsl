// El papel: mezcla los tres colores y les da un brillo mojado (iChannel0 = Buffer A).

vec3 ink(vec2 uv) { return texture(iChannel0, uv).rgb; }

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    vec2 uv = fragCoord / iResolution.xy, px = 1.5 / iResolution.xy;
    vec3 k = ink(uv);
    vec3 weight = vec3(1.0, 0.8, 0.6);
    float gx = dot(ink(uv + vec2(px.x, 0)) - ink(uv - vec2(px.x, 0)), weight);
    float gy = dot(ink(uv + vec2(0, px.y)) - ink(uv - vec2(0, px.y)), weight);

    vec3 col = vec3(0.150, 0.085, 0.340);
    col = mix(col, vec3(0.05, 0.62, 0.70), smoothstep(0.02, 0.75, k.b));
    col = mix(col, vec3(0.93, 0.27, 0.42), smoothstep(0.02, 0.70, k.r));
    col = mix(col, vec3(1.00, 0.74, 0.36), smoothstep(0.04, 0.75, k.g));

    vec3 n = normalize(vec3(-gx, -gy, 0.22));
    vec3 l = normalize(vec3(-0.45, 0.65, 0.60));
    float dif = clamp(dot(n, l), 0.0, 1.0);
    float spe = pow(clamp(dot(reflect(-l, n), vec3(0, 0, 1)), 0.0, 1.0), 26.0);
    col *= 0.50 + 0.80 * dif;
    col += vec3(1.0, 0.95, 0.88) * spe * 0.32;

    vec2 q = uv - 0.5;
    col *= 1.0 - 0.75 * dot(q, q);
    fragColor = vec4(col, 1.0);
}
