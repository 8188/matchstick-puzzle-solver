export function getBrowserStorage(key) {
    try {
        return localStorage.getItem(key);
    } catch (e) {
        return null;
    }
}

export function setBrowserStorage(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch (e) {
        // 存储不可用时忽略
    }
}
