import io

import matplotlib

# Use non-interactive backend so Flask can render PNG charts safely without a GUI window
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from services.dataset_service import UploadValidationError, load_dataset
from services.preview_service import infer_column_type


def _get_numeric_columns(df: pd.DataFrame) -> list[str]:
    """Return column names whose inferred type is integer or float."""
    numeric_cols = []
    for col in df.columns:
        if infer_column_type(df[col]) in ("integer", "float"):
            numeric_cols.append(str(col))
    return numeric_cols


def get_plot_options(session_id: str, version: str = "working") -> dict:
    """Return available Matplotlib statistical plot options for the dataset."""
    df, _ = load_dataset(session_id, version=version)
    numeric_cols = _get_numeric_columns(df)

    return {
        "session_id": session_id,
        "version": version,
        "numeric_columns": numeric_cols,
        "can_plot_histogram": len(numeric_cols) >= 1,
        "can_plot_boxplot": len(numeric_cols) >= 1,
        "can_plot_heatmap": len(numeric_cols) >= 2,
    }


def _render_figure_to_png(fig) -> io.BytesIO:
    """Save a Matplotlib figure to an in-memory PNG buffer."""
    buf = io.BytesIO()
    fig.tight_layout()
    fig.savefig(buf, format="png", dpi=130, bbox_inches="tight")
    buf.seek(0)
    return buf


def generate_statistical_plot(
    session_id: str,
    plot_type: str,
    column: str | None = None,
    version: str = "working",
) -> io.BytesIO:
    """Generate a statistical Matplotlib plot on demand and close the figure immediately."""
    if plot_type not in ("histogram", "boxplot", "heatmap"):
        raise UploadValidationError(
            "Invalid plot type. Use 'histogram', 'boxplot', or 'heatmap'.", 400
        )

    df, _ = load_dataset(session_id, version=version)
    numeric_cols = _get_numeric_columns(df)

    if not numeric_cols:
        raise UploadValidationError(
            "This dataset has no numeric columns available for statistical plots.", 400
        )

    fig = None
    try:
        if plot_type == "histogram":
            target_col = column or numeric_cols[0]
            if target_col not in numeric_cols:
                raise UploadValidationError(
                    f"Column '{target_col}' is not a valid numeric column.", 400
                )

            values = pd.to_numeric(df[target_col], errors="coerce").dropna()
            if values.empty:
                raise UploadValidationError(
                    f"Column '{target_col}' has no numeric values to plot.", 400
                )

            fig, ax = plt.subplots(figsize=(7, 4.2))
            bins = min(20, max(5, int(np.sqrt(len(values)))))
            ax.hist(
                values,
                bins=bins,
                color="#4f46e5",
                alpha=0.82,
                edgecolor="#ffffff",
                linewidth=1.0,
            )
            mean_val = float(values.mean())
            median_val = float(values.median())
            ax.axvline(mean_val, color="#e11d48", linestyle="--", linewidth=1.6, label=f"Mean: {mean_val:.2f}")
            ax.axvline(median_val, color="#059669", linestyle=":", linewidth=1.8, label=f"Median: {median_val:.2f}")

            ax.set_title(f"Distribution Histogram — {target_col}", fontsize=12, fontweight="bold", pad=10)
            ax.set_xlabel(target_col, fontsize=10)
            ax.set_ylabel("Frequency (Rows)", fontsize=10)
            ax.grid(axis="y", linestyle="--", alpha=0.35)
            ax.legend(frameon=True, fontsize=9)
            return _render_figure_to_png(fig)

        if plot_type == "boxplot":
            target_col = column or numeric_cols[0]
            if target_col not in numeric_cols:
                raise UploadValidationError(
                    f"Column '{target_col}' is not a valid numeric column.", 400
                )

            values = pd.to_numeric(df[target_col], errors="coerce").dropna()
            if values.empty:
                raise UploadValidationError(
                    f"Column '{target_col}' has no numeric values to plot.", 400
                )

            fig, ax = plt.subplots(figsize=(7, 3.6))
            ax.boxplot(
                values,
                vert=False,
                patch_artist=True,
                boxprops={"facecolor": "#e0e7ff", "color": "#4f46e5", "linewidth": 1.5},
                medianprops={"color": "#059669", "linewidth": 2},
                whiskerprops={"color": "#64748b", "linewidth": 1.2},
                capprops={"color": "#64748b", "linewidth": 1.2},
                flierprops={
                    "marker": "o",
                    "markerfacecolor": "#f59e0b",
                    "markeredgecolor": "#b45309",
                    "markersize": 7,
                },
            )
            ax.set_title(f"Spread & Potential Outliers (Box Plot) — {target_col}", fontsize=12, fontweight="bold", pad=10)
            ax.set_xlabel(target_col, fontsize=10)
            ax.set_yticks([])
            ax.grid(axis="x", linestyle="--", alpha=0.35)
            return _render_figure_to_png(fig)

        # plot_type == "heatmap"
        if len(numeric_cols) < 2:
            raise UploadValidationError(
                "At least 2 numeric columns are required to generate a correlation heatmap.",
                400,
            )

        selected_cols = numeric_cols[:10]  # Cap at 10 columns so labels stay readable
        numeric_df = df[selected_cols].apply(pd.to_numeric, errors="coerce")
        corr = numeric_df.corr().fillna(0.0)

        size = max(5.0, min(8.5, 0.7 * len(selected_cols) + 2.5))
        fig, ax = plt.subplots(figsize=(size, size * 0.82))
        im = ax.imshow(corr.values, cmap="coolwarm", vmin=-1, vmax=1)

        ax.set_xticks(range(len(selected_cols)))
        ax.set_yticks(range(len(selected_cols)))
        ax.set_xticklabels(selected_cols, rotation=30, ha="right", fontsize=9)
        ax.set_yticklabels(selected_cols, fontsize=9)
        ax.set_title("Numeric Correlation Heatmap", fontsize=12, fontweight="bold", pad=12)

        for i in range(len(selected_cols)):
            for j in range(len(selected_cols)):
                val = corr.values[i, j]
                text_color = "#ffffff" if abs(val) > 0.55 else "#0f172a"
                ax.text(j, i, f"{val:.2f}", ha="center", va="center", color=text_color, fontsize=8.5)

        fig.colorbar(im, ax=ax, fraction=0.046, pad=0.04)
        return _render_figure_to_png(fig)
    finally:
        # Always close the figure object so repeated requests do not leak memory
        if fig is not None:
            plt.close(fig)
