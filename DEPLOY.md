# Publicar Religion AR en GitHub Pages

## Primera configuracion

1. Crea un repositorio nuevo en GitHub llamado `religion-ar`.
2. Sube el contenido de esta carpeta a la rama `main`.
3. En GitHub abre **Settings > Pages**.
4. En **Build and deployment**, selecciona **GitHub Actions**.
5. Espera a que termine el flujo `Publicar Religion AR`.

La URL tendra esta forma:

```text
https://TU-USUARIO.github.io/religion-ar/
```

## Actualizacion semanal

Dentro de `content` coloca:

```text
content/
  leccion.json
  modelo.glb
```

En `leccion.json`, el campo `modelo` debe tener exactamente el nombre del archivo:

```json
{
  "modelo": "modelo.glb"
}
```

Sube los cambios a `main`. GitHub Pages publicara la nueva leccion automaticamente.
