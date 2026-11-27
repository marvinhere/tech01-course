
#ifndef TECH01_H
#define TECH01_H

#include <iostream>
#include <sstream>
#include <string>

// ========================================
// TECH01 - Biblioteca de entrada y salida
// ========================================

// Leer texto incluyendo espacios
inline std::string getText(const std::string& mensaje = "") {
    std::cout << mensaje;
    std::string texto;
    std::getline(std::cin, texto);
    return texto;
}

// Leer numeros enteros
inline int getInt(const std::string& mensaje = "") {
    while (true) {
        std::string entrada = getText(mensaje);
        std::istringstream flujo(entrada);
        int valor;
        char extra;

        if ((flujo >> valor) && !(flujo >> extra)) {
            return valor;
        }

        std::cout << "Ingrese un numero entero valido.\n";
    }
}

// Leer numeros decimales
inline float getFloat(const std::string& mensaje = "") {
    while (true) {
        std::string entrada = getText(mensaje);
        std::istringstream flujo(entrada);
        float valor;
        char extra;

        if ((flujo >> valor) && !(flujo >> extra)) {
            return valor;
        }

        std::cout << "Ingrese un numero decimal valido.\n";
    }
}

// Imprimir uno o varios valores
// Agrega un salto de linea al finalizar
template <typename... Args>
inline void print(const Args&... args) {
    using expandir = int[];
    (void)expandir{0, ((void)(std::cout << args), 0)...};
    std::cout << '\n';
}

#endif // TECH01_H
