package domain

import (
	"errors"
	"math"
)

// TotalCents prices a bounded quantity using only explicit inputs.
func TotalCents(quantity, unitCents int64) (int64, error) {
	if quantity < 1 || quantity > 100 || unitCents < 0 || unitCents > math.MaxInt64/quantity {
		return 0, errors.New("invalid quote inputs")
	}
	return quantity * unitCents, nil
}
