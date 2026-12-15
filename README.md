# Religion AR

Prototipo local para preparar lecciones de realidad aumentada y publicarlas como una experiencia web estatica.

## Ejecutar localmente

Desde esta carpeta, inicia un servidor estatico. Por ejemplo:

```powershell
py -m http.server 4173
```

Luego abre `http://localhost:4173`.

El navegador necesita `localhost` o HTTPS para probar funciones de camara y WebXR.

## Flujo actual

1. Abre la pestaña **Editor**.
2. Carga un modelo `.glb` o usa el modelo de demostracion.
3. Agrega textos y ajusta sus coordenadas.
4. Descarga `leccion.json` y el modelo seleccionado.
5. Publica esos archivos junto con la aplicacion estatica.

La carpeta `content` contiene la leccion que se muestra al abrir el visor. Para publicar una clase, coloca dentro de esa carpeta `leccion.json` y el modelo `.glb` indicado por el campo `modelo`.
